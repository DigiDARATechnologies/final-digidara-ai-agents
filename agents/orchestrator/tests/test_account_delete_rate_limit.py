"""DELETE /auth/me re-checks the account password before erasing everything, so it
is rate limited like the other password checks: 5 a minute per caller and per account."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import agent_data, job_data
from app.auth import routes as auth_routes
from app.rate_limit import limiter

EMAIL = "deleter@example.com"
PASSWORD = "right-pass-123"


@pytest.fixture
def api(database, monkeypatch):
    app = FastAPI()
    app.state.limiter = limiter
    app.include_router(auth_routes.router)
    limiter.reset()
    erased = []
    monkeypatch.setattr(agent_data, "delete_user_data", lambda user_id, email: erased.append(("agents", user_id)))
    monkeypatch.setattr(job_data, "delete_user_data", lambda user_id: erased.append(("jobs", user_id)))
    with TestClient(app) as client:
        client.erased = erased
        yield client
    limiter.reset()


def token_for(api):
    response = api.post("/auth/signup", json={"name": "Deleter", "email": EMAIL, "password": PASSWORD, "consent": True})
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def delete(api, headers, password):
    return api.request("DELETE", "/auth/me", headers=headers, json={"password": password})


def test_correct_password_still_deletes_the_account(api):
    headers = token_for(api)
    assert delete(api, headers, PASSWORD).status_code == 204
    assert [kind for kind, _ in api.erased] == ["agents", "jobs"]


def test_password_guesses_stop_after_five_a_minute(api):
    headers = token_for(api)
    for _ in range(5):
        assert delete(api, headers, "wrong-guess").status_code == 401
    # The sixth try is refused before the password is even checked, right or wrong.
    response = delete(api, headers, PASSWORD)
    assert response.status_code == 429
    assert api.erased == []


def test_per_account_limit_applies_without_a_password_too(api, monkeypatch):
    # Google-only accounts have no password to check; the attempt is still counted.
    headers = token_for(api)
    monkeypatch.setattr(auth_routes, "allow_account_attempt", lambda scope, account, limit: scope != "delete-account")
    response = delete(api, headers, PASSWORD)
    assert response.status_code == 429
    assert api.erased == []
