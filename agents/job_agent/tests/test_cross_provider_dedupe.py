"""Cross-provider duplicate detection (service._dedupe_key + process_run).

The same posting reached through JSearch, PR Labs and Apify carries a
different apply URL each time, so content_hash cannot catch it. These tests
pin the conservative rule: skip a job only when this source has no copy of
its own AND another source already holds a live (or admin-rejected) copy.
"""
import unittest
from datetime import datetime
from unittest.mock import MagicMock, patch

import mysql.connector

from job_agent import service
from job_agent.service import _clean_job, _dedupe_key


def _job(**overrides):
    job = {
        "external_id": "jsearch-1",
        "title": "Python Developer",
        "company": "Acme Technologies Pvt Ltd",
        "location": "Chennai, Tamil Nadu, India",
        "apply_url": "https://www.linkedin.com/jobs/view/1",
        "description": "Python, Django",
    }
    job.update(overrides)
    return job


class DedupeKeyTests(unittest.TestCase):
    def test_same_posting_from_two_providers_has_the_same_key(self):
        via_jsearch = _clean_job(_job())
        via_prlabs = _clean_job(_job(
            external_id="prlabs-9",
            title="Python  Developer",
            company="ACME Technologies Private Limited",
            location="Chennai",
            apply_url="https://in.indeed.com/viewjob?jk=abc",
        ))
        self.assertNotEqual(via_jsearch["content_hash"], via_prlabs["content_hash"])
        self.assertEqual(via_jsearch["dedupe_key"], via_prlabs["dedupe_key"])

    def test_district_aliases_match(self):
        self.assertEqual(
            _clean_job(_job(location="Trichy, Tamil Nadu"))["dedupe_key"],
            _clean_job(_job(location="Tiruchirappalli"))["dedupe_key"],
        )

    def test_different_city_title_or_company_differ(self):
        base = _clean_job(_job())["dedupe_key"]
        self.assertNotEqual(base, _clean_job(_job(location="Coimbatore"))["dedupe_key"])
        self.assertNotEqual(base, _clean_job(_job(title="Java Developer"))["dedupe_key"])
        self.assertNotEqual(base, _clean_job(_job(company="Globex"))["dedupe_key"])

    def test_language_symbols_are_kept(self):
        self.assertNotEqual(
            _clean_job(_job(title="C++ Developer"))["dedupe_key"],
            _clean_job(_job(title="C# Developer"))["dedupe_key"],
        )

    def test_no_key_without_title_or_company(self):
        self.assertIsNone(_dedupe_key({"title": "!!", "company": "Acme"}))
        self.assertIsNone(_dedupe_key({"title": "Dev", "company": "Pvt Ltd"}))

    def test_invalid_job_is_still_rejected(self):
        self.assertIsNone(_clean_job(_job(apply_url="")))


class _FakeCursor:
    """Answers process_run's SELECTs from simple in-memory rules."""

    def __init__(self, own_row=False, other_source_row=False, insert_conflict=False):
        self.own_row = own_row
        self.other_source_row = other_source_row
        self.insert_conflict = insert_conflict
        self.executed = []
        self.rowcount = 0
        self._next = None

    def execute(self, sql, params=None):
        self.executed.append((" ".join(sql.split()), params))
        text = self.executed[-1][0]
        self._next = None
        self.rowcount = 0
        if text.startswith("SELECT r.id AS run_id"):
            self._next = {"run_id": 1, "id": 5, "name": "prlabs:python_developer:chennai",
                          "source_type": "prlabs", "parser_config": "{}"}
        elif text.startswith("SELECT NOW()"):
            self._next = {"now": datetime(2026, 12, 2, 9, 0)}
        elif text.startswith("SELECT id FROM jobs WHERE content_hash"):
            self._next = {"id": 11} if self.own_row else None
        elif text.startswith("SELECT id FROM jobs WHERE dedupe_key"):
            self._next = {"id": 22} if self.other_source_row else None
        elif text.startswith("SELECT COUNT(*) AS n"):
            self._next = {"n": 1}
        elif text.startswith("INSERT INTO jobs"):
            if self.insert_conflict:
                raise mysql.connector.IntegrityError("duplicate")
            self.rowcount = 1
        elif text.startswith("UPDATE jobs SET title"):
            self.rowcount = 1

    def fetchone(self):
        return self._next

    def close(self):
        pass

    def statements(self, prefix):
        return [entry for entry in self.executed if entry[0].startswith(prefix)]


class ProcessRunDedupeTests(unittest.TestCase):
    def _run(self, cursor, jobs):
        db = MagicMock()
        db.cursor.return_value = cursor
        with patch.object(service, "get_db", return_value=db), \
                patch.object(service, "scrape_source", return_value=jobs):
            return service.process_run(1)

    def test_job_already_held_by_another_source_is_skipped(self):
        cursor = _FakeCursor(own_row=False, other_source_row=True)
        result = self._run(cursor, [_job()])
        self.assertEqual(result["duplicates"], 1)
        self.assertEqual(result["inserted"], 0)
        self.assertEqual(cursor.statements("INSERT INTO jobs"), [])
        # Other source excluded by id; only live or admin-rejected copies count.
        sql, params = cursor.statements("SELECT id FROM jobs WHERE dedupe_key")[0]
        self.assertIn("source_id <> %s", sql)
        self.assertIn("status IN ('active', 'rejected')", sql)
        self.assertEqual(params[1], 5)

    def test_new_job_is_inserted_with_its_key(self):
        cursor = _FakeCursor(own_row=False, other_source_row=False)
        result = self._run(cursor, [_job()])
        self.assertEqual((result["inserted"], result["duplicates"]), (1, 0))
        sql, params = cursor.statements("INSERT INTO jobs")[0]
        self.assertIn("dedupe_key", sql)
        self.assertEqual(params[-1], _clean_job(_job())["dedupe_key"])
        self.assertEqual(sql.count("%s"), len(params))

    def test_source_that_owns_a_copy_always_refreshes_it(self):
        # Even if another source also holds it, this source's own row must
        # be refreshed, or its reconciliation would expire a job it still lists.
        cursor = _FakeCursor(own_row=True, other_source_row=True, insert_conflict=True)
        result = self._run(cursor, [_job()])
        self.assertEqual((result["updated"], result["duplicates"]), (1, 0))
        self.assertEqual(cursor.statements("SELECT id FROM jobs WHERE dedupe_key"), [])
        sql, params = cursor.statements("UPDATE jobs SET title")[0]
        self.assertIn("dedupe_key=%s", sql)
        self.assertEqual(sql.count("%s"), len(params))

    def test_rejected_jobs_are_still_counted_as_rejected(self):
        cursor = _FakeCursor()
        result = self._run(cursor, [_job(apply_url="not-a-url"), _job()])
        self.assertEqual((result["rejected"], result["inserted"]), (1, 1))


if __name__ == "__main__":
    unittest.main()
