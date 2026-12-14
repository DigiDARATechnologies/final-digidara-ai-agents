"""Hiring partners: request → approval → partner login → talent pool."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.admin import routes as admin
from app.auth.security import create_access_token
from app.hiring import routes as hiring_routes
from app.hiring import service
from app.hiring.models import HiringInterest, HiringShortlist
from app.models import Organization, OrganizationMember, ReadinessSnapshot, User
from app.rate_limit import limiter
from app.readiness import leaderboard
from app.readiness import service as readiness_service

REQUEST = {
    "company_name": "Acme Tech", "website": "acme.example", "industry": "Software", "company_size": "51-200",
    "city": "Chennai", "contact_name": "Priya R", "designation": "HR Lead", "email": "HR@acme.example",
    "phone": "+91 98765 43210", "roles": "Frontend developer, QA", "openings": 5,
    "skills": ["React", "react", "SQL"], "employment_types": ["full_time", "bogus"], "agree": True,
}


def _areas(score: float) -> dict:
    """Seven unlevelled areas at `score`, so the overall is `score`."""
    return {"areas": [{
        "agent_name": name, "label": label, "weight": weight, "status": "assessed", "leveled": False,
        "quality_score": score, "score": score, "strengths": [f"Strong {label.lower()}"], "gaps": [],
        "resume": {"projects": [{"title": "Chat app"}]} if name == "capstone_project_agent" else {},
    } for name, label, weight in readiness_service.AREAS]}


@pytest.fixture
def api(database, monkeypatch):
    monkeypatch.setattr(admin, "get_session", database)
    limiter.reset()
    leaderboard.clear_cache()
    app = FastAPI()
    app.include_router(hiring_routes.router)
    with TestClient(app) as client:
        yield client
    leaderboard.clear_cache()


@pytest.fixture
def people(database):
    session = database()
    try:
        session.add_all([
            User(id="admin", name="Admin", email="admin@skilldara.test", is_admin=True),
            User(id="star", name="Asha Kumar", email="asha@example.com", mobile="9876543210"),
            User(id="good", name="Ravi S", email="ravi@example.com"),
            User(id="low", name="Low Score", email="low@example.com"),
            User(id="shy", name="Hidden Learner", email="shy@example.com"),
            User(id="teacher", name="Staff Member", email="staff@example.com"),
            Organization(id="org", name="Anna University", join_code="ANNA01"),
        ])
        session.flush()
        session.add_all([
            OrganizationMember(organization_id="org", user_id="star", role="member"),
            OrganizationMember(organization_id="org", user_id="teacher", role="staff"),
        ])
        for uid, score in (("admin", 95), ("star", 92), ("good", 78), ("low", 60), ("shy", 88), ("teacher", 90)):
            session.add(ReadinessSnapshot(user_id=uid, overall=score, band="job_ready", areas=_areas(score)))
        session.commit()
    finally:
        session.close()
    service.set_hidden("shy", True)
    leaderboard.clear_cache()


def learner(user_id):
    return {"authorization": "Bearer " + create_access_token(user_id)}


def _approved_partner(api) -> tuple[str, dict]:
    request_id = api.post("/hiring/requests", json=REQUEST).json()["id"]
    created = api.post(f"/hiring/admin/requests/{request_id}/approve", json={}, headers=learner("admin")).json()
    token = api.post("/hiring/login", json={"username": created["username"], "password": created["password"]}).json()["access_token"]
    return token, created


def partner(token):
    return {"authorization": "Bearer " + token}


def test_request_is_saved_and_cleaned(api, people):
    response = api.post("/hiring/requests", json=REQUEST)
    assert response.status_code == 201
    rows = api.get("/hiring/admin/requests", headers=learner("admin")).json()
    assert rows["counts"]["pending"] == 1
    row = rows["requests"][0]
    assert row["email"] == "hr@acme.example"
    assert row["skills"] == ["React", "SQL"]
    assert row["employment_types"] == ["full_time"]
    assert row["emailed"] is False  # no SMTP in tests


@pytest.mark.parametrize("change,message", [
    ({"company_name": ""}, "company"), ({"email": "nope"}, "email"), ({"phone": "12"}, "phone"),
    ({"roles": ""}, "roles"), ({"agree": False}, "terms"),
])
def test_request_needs_the_basics(api, change, message):
    response = api.post("/hiring/requests", json={**REQUEST, **change})
    assert response.status_code == 400
    assert message in response.json()["detail"].lower()


def test_only_admins_review_requests(api, people):
    assert api.get("/hiring/admin/requests", headers=learner("star")).status_code == 403


def test_approval_creates_a_login(api, people):
    token, created = _approved_partner(api)
    assert created["username"] == "acmetech"
    assert len(created["password"]) == 12
    me = api.get("/hiring/me", headers=partner(token)).json()
    assert me["company_name"] == "Acme Tech"
    request_id = api.get("/hiring/admin/requests", headers=learner("admin")).json()["requests"][0]["id"]
    again = api.post(f"/hiring/admin/requests/{request_id}/approve", json={}, headers=learner("admin"))
    assert again.status_code == 409


def test_wrong_password_is_refused(api, people):
    _, created = _approved_partner(api)
    response = api.post("/hiring/login", json={"username": created["username"], "password": "wrong-password"})
    assert response.status_code == 401


def test_tokens_do_not_cross_over(api, people):
    token, _ = _approved_partner(api)
    # A learner token is not a partner session, and a partner token is not a learner session.
    assert api.get("/hiring/talent", headers=learner("star")).status_code == 401
    assert api.get("/hiring/visibility", headers=partner(token)).status_code == 401


def test_talent_pool_is_75_and_above_without_staff_admins_or_opt_outs(api, people):
    token, _ = _approved_partner(api)
    body = api.get("/hiring/talent", headers=partner(token)).json()
    assert [s["id"] for s in body["students"]] == ["star", "good"]
    star = body["students"][0]
    assert star["score"] == 92 and star["college"] == "Anna University"
    assert "email" not in star and "mobile" not in star
    assert body["stats"]["total"] == 2 and body["stats"]["job_ready"] == 1


def test_filters_and_detail(api, people):
    token, _ = _approved_partner(api)
    assert [s["id"] for s in api.get("/hiring/talent?min_score=80", headers=partner(token)).json()["students"]] == ["star"]
    assert [s["id"] for s in api.get("/hiring/talent?q=ravi", headers=partner(token)).json()["students"]] == ["good"]
    detail = api.get("/hiring/talent/star", headers=partner(token)).json()
    assert detail["name"] == "Asha Kumar" and len(detail["areas"]) == len(readiness_service.AREAS)
    assert detail["resume"]["projects"] == [{"title": "Chat app"}]
    assert "email" not in detail and "mobile" not in detail
    for hidden in ("low", "shy", "teacher", "admin"):
        assert api.get(f"/hiring/talent/{hidden}", headers=partner(token)).status_code == 404


def test_shortlist_and_interview_request(api, people, database):
    token, _ = _approved_partner(api)
    assert api.put("/hiring/talent/star/shortlist", headers=partner(token)).json()["shortlisted"] is True
    listed = api.get("/hiring/talent?shortlisted=true", headers=partner(token)).json()["students"]
    assert [s["id"] for s in listed] == ["star"] and listed[0]["shortlisted"]
    assert api.put("/hiring/talent/low/shortlist", headers=partner(token)).status_code == 404
    response = api.post("/hiring/talent/star/interview", json={"role": "Frontend", "message": "Next week?"}, headers=partner(token))
    assert response.status_code == 201
    assert api.post("/hiring/talent/star/interview", json={}, headers=partner(token)).status_code == 409
    assert api.get("/hiring/talent/star", headers=partner(token)).json()["interview_requested"] is True
    service.purge("star")
    session = database()
    try:
        assert session.query(HiringShortlist).count() == 0 and session.query(HiringInterest).count() == 0
    finally:
        session.close()


def test_pause_and_password_reset_end_sessions(api, people):
    token, created = _approved_partner(api)
    partner_id = created["partner"]["id"]
    api.put(f"/hiring/admin/partners/{partner_id}/status", json={"active": False}, headers=learner("admin"))
    assert api.get("/hiring/me", headers=partner(token)).status_code == 401
    assert api.post("/hiring/login", json={"username": created["username"], "password": created["password"]}).status_code == 403
    api.put(f"/hiring/admin/partners/{partner_id}/status", json={"active": True}, headers=learner("admin"))
    reset = api.post(f"/hiring/admin/partners/{partner_id}/reset-password", headers=learner("admin")).json()
    assert reset["password"] != created["password"]
    assert api.post("/hiring/login", json={"username": created["username"], "password": created["password"]}).status_code == 401
    assert api.post("/hiring/login", json={"username": created["username"], "password": reset["password"]}).status_code == 200


def test_partner_changes_own_password(api, people):
    token, created = _approved_partner(api)
    response = api.post("/hiring/me/password", json={"current_password": created["password"], "new_password": "brand-new-pass"},
                        headers=partner(token))
    assert response.status_code == 200
    assert api.get("/hiring/me", headers=partner(token)).status_code == 401  # old session revoked
    assert api.get("/hiring/me", headers=partner(response.json()["access_token"])).status_code == 200


def test_learner_can_hide_from_partners(api, people):
    assert api.get("/hiring/visibility", headers=learner("star")).json() == {
        "hidden": False, "score": 92.0, "min_readiness": 75.0, "eligible": True}
    api.put("/hiring/visibility", json={"hidden": True}, headers=learner("star"))
    token, _ = _approved_partner(api)
    assert [s["id"] for s in api.get("/hiring/talent", headers=partner(token)).json()["students"]] == ["good"]


def test_bot_field_is_ignored(api, people):
    response = api.post("/hiring/requests", json={**REQUEST, "nickname": "bot"})
    assert response.status_code == 201
    assert api.get("/hiring/admin/requests", headers=learner("admin")).json()["counts"]["pending"] == 0
