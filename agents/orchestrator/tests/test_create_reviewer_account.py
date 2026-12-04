"""scripts/create_reviewer_account.py: an already-verified store-reviewer login,
made by an operator. Runs against the per-test SQLite database only."""
import importlib.util
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import db
from app.auth import email_verification, routes as auth_routes
from app.auth.security import hash_password
from app.billing.plans import FREE_SIGNUP_POINTS, FREE_TOKENS_PER_POINT
from app.models import User
from app.rate_limit import limiter

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "create_reviewer_account.py"
EMAIL = "reviewer@example.com"
PASSWORD = "review-pass-123"


@pytest.fixture
def script():
    spec = importlib.util.spec_from_file_location("create_reviewer_account", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def stored(email=EMAIL) -> User:
    session = db.get_session()
    try:
        return session.query(User).filter_by(email=email).one()
    finally:
        session.close()


def test_creates_a_verified_learner_that_signs_in_without_a_code(database, script, monkeypatch):
    monkeypatch.setenv("EMAIL_VERIFICATION_REQUIRED", "true")
    assert script.create_or_update(EMAIL, PASSWORD, "App Review", 25) == "created"
    user = stored()
    assert user.email_verified and not user.is_admin
    assert user.password_hash != PASSWORD
    assert user.token_balance == int(25 * FREE_TOKENS_PER_POINT)
    assert user.consent_accepted_at is None  # the app asks the reviewer at first sign-in
    assert email_verification.is_verified(user)

    app = FastAPI()
    app.state.limiter = limiter
    app.include_router(auth_routes.router)
    limiter.reset()
    with TestClient(app) as client:
        response = client.post("/auth/login", json={"email": EMAIL, "password": PASSWORD})
    assert response.status_code == 200, response.text
    assert response.json()["user"]["email_verified"] is True


def test_updates_an_existing_account_without_lowering_its_coins(database, script):
    session = db.get_session()
    session.add(User(name="Old", email=EMAIL, password_hash=hash_password("old-pass-123"), token_balance=10_000_000,
                     email_code_hash="x", email_code_attempts=3))
    session.commit()
    session.close()
    before = stored()

    assert script.create_or_update(EMAIL, PASSWORD, "App Review", 25) == "updated"
    user = stored()
    assert user.email_verified
    assert user.password_hash != before.password_hash
    assert user.token_balance == 10_000_000
    assert user.session_version == (before.session_version or 0) + 1
    assert user.email_code_hash is None and user.email_code_attempts == 0
    assert user.name == "Old"


def test_refuses_a_platform_admin(database, script):
    session = db.get_session()
    session.add(User(name="Admin", email=EMAIL, password_hash=hash_password("admin-pass-123"), is_admin=True))
    session.commit()
    session.close()
    before = stored().password_hash
    with pytest.raises(script.ReviewerAccountError):
        script.create_or_update(EMAIL, PASSWORD, "App Review", 25)
    assert stored().password_hash == before


def test_settings_come_from_the_environment_or_a_prompt(script):
    env = {"REVIEWER_EMAIL": " Reviewer@Example.com ", "REVIEWER_PASSWORD": PASSWORD}
    settings = script.read_settings(env, interactive=False)
    assert settings == {"email": EMAIL, "password": PASSWORD, "name": "App Review", "coins": int(FREE_SIGNUP_POINTS)}

    answers = iter([PASSWORD, PASSWORD])
    prompted = script.read_settings({}, ask=lambda _: EMAIL, ask_secret=lambda _: next(answers), interactive=True)
    assert prompted["email"] == EMAIL and prompted["password"] == PASSWORD


@pytest.mark.parametrize("env", [
    {},                                                                    # nothing given, no terminal
    {"REVIEWER_EMAIL": "not-an-email", "REVIEWER_PASSWORD": PASSWORD},
    {"REVIEWER_EMAIL": EMAIL, "REVIEWER_PASSWORD": "short"},
    {"REVIEWER_EMAIL": EMAIL, "REVIEWER_PASSWORD": PASSWORD, "REVIEWER_COINS": "500"},
    {"REVIEWER_EMAIL": EMAIL, "REVIEWER_PASSWORD": PASSWORD, "REVIEWER_COINS": "lots"},
])
def test_bad_settings_are_refused(script, env):
    with pytest.raises(script.ReviewerAccountError):
        script.read_settings(env, interactive=False)


def test_prompted_passwords_must_match(script):
    answers = iter([PASSWORD, "something-else"])
    with pytest.raises(script.ReviewerAccountError):
        script.read_settings({}, ask=lambda _: EMAIL, ask_secret=lambda _: next(answers), interactive=True)


def test_prints_only_done_and_never_the_password(database, script, monkeypatch, capsys):
    monkeypatch.setenv("REVIEWER_EMAIL", EMAIL)
    monkeypatch.setenv("REVIEWER_PASSWORD", PASSWORD)
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    assert script.main() == 0
    out, err = capsys.readouterr()
    assert out == "done\n" and err == ""
    assert stored().email_verified


def test_a_failure_says_why_without_the_password(database, script, monkeypatch, capsys):
    monkeypatch.setenv("REVIEWER_EMAIL", EMAIL)
    monkeypatch.setenv("REVIEWER_PASSWORD", "short")
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    assert script.main() == 1
    out, err = capsys.readouterr()
    assert out == "" and "short" not in err and "at least" in err


def test_the_app_never_imports_the_script():
    app_dir = Path(__file__).resolve().parent.parent / "app"
    assert not any("create_reviewer_account" in p.read_text(encoding="utf-8") for p in app_dir.rglob("*.py"))
