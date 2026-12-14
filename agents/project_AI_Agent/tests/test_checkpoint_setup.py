"""Checkpoint table setup must survive concurrent workers and half-done runs."""
from unittest.mock import MagicMock

import pymysql
import pytest

from app.graph.graph import _setup_checkpoint_tables


class FakeCursor:
    def __init__(self, recorded_version, failing):
        self.recorded_version = recorded_version
        self.failing = failing  # statement -> MySQL error code it raises
        self.executed = []
        self._result = None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=None):
        self.executed.append((sql, params))
        if sql in self.failing:
            raise pymysql.err.OperationalError(self.failing[sql], "already exists")
        if sql.startswith("SELECT GET_LOCK"):
            self._result = (1,)
        elif sql.startswith("SELECT MAX(v)"):
            self._result = (self.recorded_version,)

    def fetchone(self):
        return self._result


def run_setup(recorded_version, failing):
    cursor = FakeCursor(recorded_version, failing)
    conn = MagicMock()
    conn.cursor.return_value = cursor
    checkpointer = MagicMock()
    checkpointer.MIGRATIONS = ["create migrations", "m1", "add column task_path", "m3"]
    _setup_checkpoint_tables(conn, checkpointer)
    return cursor.executed


def test_applied_but_unrecorded_migration_is_recorded_and_setup_continues():
    executed = run_setup(recorded_version=1, failing={"add column task_path": 1060})
    statements = [sql for sql, _ in executed]
    recorded = [params[0] for sql, params in executed if sql.startswith("INSERT IGNORE")]
    assert recorded == [2, 3]
    assert "m3" in statements
    assert statements[-1].startswith("SELECT RELEASE_LOCK")


def test_fresh_database_runs_every_migration_under_the_lock():
    executed = run_setup(recorded_version=None, failing={})
    statements = [sql for sql, _ in executed]
    assert statements[0].startswith("SELECT GET_LOCK")
    assert statements[-1].startswith("SELECT RELEASE_LOCK")
    assert [p[0] for s, p in executed if s.startswith("INSERT IGNORE")] == [0, 1, 2, 3]


def test_other_mysql_errors_still_fail_and_release_the_lock():
    cursor = FakeCursor(recorded_version=0, failing={"m1": 1045})
    conn = MagicMock()
    conn.cursor.return_value = cursor
    checkpointer = MagicMock()
    checkpointer.MIGRATIONS = ["create migrations", "m1"]
    with pytest.raises(pymysql.err.OperationalError):
        _setup_checkpoint_tables(conn, checkpointer)
    assert cursor.executed[-1][0].startswith("SELECT RELEASE_LOCK")
