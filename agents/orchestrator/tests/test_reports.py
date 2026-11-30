"""Management reports (on screen and PDF), a university's view of its
colleges in totals only, and a college's full data export (logged)."""
import io
import json
import zipfile

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.gateway import routes as gateway
from app.models import Conversation, ConversationMessage, OrgAccessLog, User
from app.organizations import licences
from app.organizations import routes as org_routes
from app.rate_limit import limiter
from app.registry import routes as registry_routes
from test_phase2 import _make_org, agents, auth, users  # noqa: F401 - fixtures


@pytest.fixture
def app_client(database, monkeypatch):
    from app.admin import routes as admin_routes

    monkeypatch.setattr(admin_routes, "get_session", database)
    limiter.reset()
    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    for module in (registry_routes, gateway, org_routes, admin_routes):
        app.include_router(module.router)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def college(app_client, users, database):  # noqa: F811
    """"admin" owns Anna University (a college); "learner" is a student who has chatted."""
    org = _make_org(app_client)["organization"]
    assert app_client.post("/organizations/join", headers=auth(), json={"join_code": org["join_code"]}).status_code == 200
    with database() as session:
        session.add(Conversation(id="c1", user_id="learner", agent_id="aptitude", title="Practice", updated_at_ms=1))
        session.add(ConversationMessage(conversation_id="c1", user_id="learner", position=0, role="user",
                                        content="Help me with percentages", display_time="10:00"))
        session.commit()
    return org


@pytest.fixture
def university(app_client, college, database):
    """"admin2" owns a university; Anna University is put under it."""
    with database() as session:
        session.add(User(id="admin2", name="Uni Admin", email="admin2@example.test", email_verified=True,
                         token_balance=1000, password_hash="x"))
        session.commit()
    created = app_client.post("/organizations/platform", headers=auth("platform"), json={
        "name": "State University", "kind": "university", "admin_email": "admin2@example.test"})
    assert created.status_code == 201, created.text
    uni_id = created.json()["organization"]["id"]
    linked = app_client.patch(f"/organizations/platform/{college['id']}", headers=auth("platform"), json={"parent_id": uni_id})
    assert linked.status_code == 200 and linked.json()["parent_id"] == uni_id
    return uni_id


def test_the_report_shows_readiness_needs_use_and_licence(app_client, agents, college):  # noqa: F811
    licences.record_offline(college["id"], 50, 12, "NEFT", "platform")
    app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json={"action": "create_test", "payload": {}})
    body = app_client.get(f"/organizations/{college['id']}/report", headers=auth("admin")).json()
    assert body["organization"]["name"] == "Anna University"
    assert body["totals"]["learners"] >= 1
    assert body["usage_month"]["calls"] == 1 and body["usage_month"]["by_agent"][0]["agent"] == "aptitude_agent"
    assert body["licence"]["state"] == "active" and body["licence"]["seats"] == 50
    assert {"by_department", "by_year", "weakest_areas", "top_gaps"} <= set(body)
    assert app_client.get(f"/organizations/{college['id']}/report", headers=auth()).status_code == 403


def test_the_report_downloads_as_a_pdf(app_client, college):
    pdf = app_client.get(f"/organizations/{college['id']}/report.pdf", headers=auth("admin"))
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF") and "Anna-University" in pdf.headers["content-disposition"]


def test_a_university_sees_its_colleges_in_totals_only(app_client, college, university):
    body = app_client.get(f"/organizations/{university}/colleges", headers=auth("admin2")).json()
    assert [c["name"] for c in body["colleges"]] == ["Anna University"]
    text = json.dumps(body)
    assert "learner@example.test" not in text and "Learner" not in text
    # Its admins cannot open the college's students, or change anything there.
    assert app_client.get(f"/organizations/{college['id']}/members", headers=auth("admin2")).status_code == 403
    assert app_client.get(f"/organizations/{college['id']}/report", headers=auth("admin2")).status_code == 403
    assert app_client.post(f"/organizations/{college['id']}/codes", headers=auth("admin2"), json={"label": "x"}).status_code == 403
    # The college's own admin is not the university's.
    assert app_client.get(f"/organizations/{university}/colleges", headers=auth("admin")).status_code == 403


def test_only_one_level_of_university(app_client, college, university):
    assert app_client.patch(f"/organizations/platform/{university}", headers=auth("platform"),
                            json={"parent_id": college["id"]}).status_code == 400
    assert app_client.patch(f"/organizations/platform/{college['id']}", headers=auth("platform"),
                            json={"parent_id": college["id"]}).status_code == 400
    assert app_client.patch(f"/organizations/platform/{college['id']}", headers=auth("admin"),
                            json={"parent_id": ""}).status_code == 403
    out = app_client.patch(f"/organizations/platform/{college['id']}", headers=auth("platform"), json={"parent_id": ""})
    assert out.status_code == 200 and out.json()["parent_id"] is None


def test_the_export_holds_everything_and_is_logged(app_client, college, database):
    response = app_client.get(f"/organizations/{college['id']}/export", headers=auth("admin"))
    assert response.status_code == 200 and response.headers["content-type"] == "application/zip"
    archive = zipfile.ZipFile(io.BytesIO(response.content))
    assert set(archive.namelist()) == {"README.txt", "members.csv", "levels.csv", "readiness_areas.csv", "licences.csv", "chats.json"}
    assert "learner@example.test" in archive.read("members.csv").decode()
    chats = json.loads(archive.read("chats.json"))
    assert chats[0]["student"] == "learner@example.test" and chats[0]["messages"][0]["content"] == "Help me with percentages"
    with database() as session:
        entry = session.query(OrgAccessLog).filter_by(organization_id=college["id"], action="export").one()
        assert entry.viewer_id == "admin"
    assert app_client.get(f"/organizations/{college['id']}/export", headers=auth()).status_code == 403


def test_a_student_who_stopped_sharing_has_no_chats_in_the_export(app_client, college, database):
    from app.models import OrganizationMember

    with database() as session:
        session.query(OrganizationMember).filter_by(user_id="learner").update({"progress_shared_at": None})
        session.commit()
    archive = zipfile.ZipFile(io.BytesIO(app_client.get(f"/organizations/{college['id']}/export", headers=auth("admin")).content))
    assert json.loads(archive.read("chats.json")) == []
