"""A college's own address and look, joining with a college email (one
click, never automatic), agents on or off per college, and carrying a
sign-in from www to the college's subdomain."""
import base64
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import routes as auth_routes
from app.gateway import routes as gateway
from app.models import AuthHandoff, OrganizationMember, User
from app.organizations import licences
from app.organizations import routes as org_routes
from app.rate_limit import limiter
from app.registry import routes as registry_routes
from test_phase2 import _list_students, _make_org, agents, auth, users  # noqa: F401 - fixtures

PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 64).decode()


@pytest.fixture
def app_client(database, monkeypatch):
    from app.admin import routes as admin_routes

    monkeypatch.setattr(admin_routes, "get_session", database)
    limiter.reset()
    app = FastAPI()
    for module in (registry_routes, gateway, org_routes, auth_routes, admin_routes):
        app.include_router(module.router)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def college(app_client, users):  # noqa: F811
    org = _make_org(app_client)["organization"]
    saved = app_client.put(f"/organizations/{org['id']}/branding", headers=auth("admin"), json={
        "slug": "anna-univ", "brand_color": "#1D4ED8", "font_family": "Poppins", "welcome_text": "Welcome,  Anna students!", "logo": PNG,
        "email_domains": ["@Anna.edu.in", "anna.edu.in"]})
    assert saved.status_code == 200, saved.text
    return org


def set_email(database, user_id, email, google=False, verified=True):
    with database() as session:
        session.query(User).filter_by(id=user_id).update(
            {"email": email, "email_verified": verified, "google_id": f"g-{user_id}" if google else None})
        session.commit()


def test_the_public_page_shows_only_the_look(app_client, college):
    page = app_client.get("/organizations/public/anna-univ").json()
    assert page == {"slug": "anna-univ", "name": "Anna University", "kind": "college", "brand_color": "#1d4ed8",
                    "font_family": "poppins", "accessibility": None, "welcome_text": "Welcome, Anna students!", "has_logo": True, "email_join": True}
    logo = app_client.get("/organizations/public/ANNA-UNIV/logo")
    assert logo.status_code == 200 and logo.headers["content-type"] == "image/png"
    assert app_client.get("/organizations/public/nobody").status_code == 404


def test_settings_are_checked_and_kept_to_the_college(app_client, college, users):  # noqa: F811
    org_id = college["id"]
    bad = [{"slug": "www"}, {"slug": "a"}, {"slug": "Bad Slug"}, {"brand_color": "blue"}, {"font_family": "Comic Sans"},
           {"email_domains": ["gmail.com"]}, {"email_domains": ["not a domain"]}, {"enabled_agents": []},
           {"enabled_agents": ["nope_agent"]}, {"logo": "data:image/png;base64,AAAA"}]
    for body in bad:
        assert app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json=body).status_code == 400, body
    # A student cannot change them; another college's admin cannot either.
    assert app_client.put(f"/organizations/{org_id}/branding", headers=auth(), json={"slug": "mine"}).status_code == 403
    # Two colleges cannot share an address.
    with_other = app_client.post("/organizations/platform", headers=auth("platform"), json={
        "name": "Other College", "kind": "college", "admin_email": "other@example.test"})
    other_id = with_other.json()["organization"]["id"]
    taken = app_client.put(f"/organizations/{other_id}/branding", headers=auth("platform"), json={"slug": "anna-univ"})
    assert taken.status_code == 409
    # Only the sent fields change; the domains were cleaned.
    view = app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json={"welcome_text": "Hi"}).json()
    assert view["slug"] == "anna-univ" and view["email_domains"] == ["anna.edu.in"] and view["welcome_text"] == "Hi"
    # The platform admin's list shows every organization's address.
    listed = {o["id"]: o for o in app_client.get("/organizations/all", headers=auth("platform")).json()}
    assert listed[org_id]["slug"] == "anna-univ" and listed[other_id]["slug"] is None


def test_a_verified_college_email_joins_in_one_click(app_client, college, database):
    set_email(database, "other", "ravi@anna.edu.in", google=True)
    # On the domain but not on any staff list: no one-click joining, and the offer says why.
    offer = app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()
    assert offer["state"] == "not_listed" and offer["email"] == "ravi@anna.edu.in"
    refused = app_client.post("/organizations/join-by-email", headers=auth("other"), json={"slug": "anna-univ"})
    assert refused.status_code == 403 and "student list" in refused.json()["detail"]
    _list_students(college["id"], "ravi@anna.edu.in")
    offer = app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()
    assert offer["state"] == "email" and offer["name"] == "Anna University"
    # Nothing happened yet: offering is not joining.
    with database() as session:
        assert session.query(OrganizationMember).filter_by(user_id="other").first() is None
    joined = app_client.post("/organizations/join-by-email", headers=auth("other"), json={"slug": "anna-univ"})
    assert joined.status_code == 200 and joined.json()["progress_shared"] is True
    assert app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()["state"] == "member"


def test_another_or_unverified_email_needs_a_join_code(app_client, college, database):
    set_email(database, "other", "ravi@gmail.com", google=True)
    assert app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()["state"] == "not_listed"
    # On a staff list: the join code is the way in.
    _list_students(college["id"], "ravi@gmail.com")
    assert app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()["state"] == "code"
    assert app_client.post("/organizations/join-by-email", headers=auth("other"), json={"slug": "anna-univ"}).status_code == 403
    # On the domain but the address was never proven.
    set_email(database, "other", "ravi@anna.edu.in", verified=False)
    assert app_client.post("/organizations/join-by-email", headers=auth("other"), json={"slug": "anna-univ"}).status_code in (403, 401)


def test_email_joining_respects_the_seats(app_client, college, database):
    assert app_client.post("/organizations/join", headers=auth(), json={"join_code": college["join_code"]}).status_code == 200
    licences.record_offline(college["id"], 1, 6, "pilot", "platform")
    set_email(database, "other", "ravi@anna.edu.in", google=True)
    _list_students(college["id"], "ravi@anna.edu.in")
    assert app_client.get("/organizations/offer/anna-univ", headers=auth("other")).json()["state"] == "full"
    full = app_client.post("/organizations/join-by-email", headers=auth("other"), json={"slug": "anna-univ"})
    assert full.status_code == 409 and "seat" in full.json()["detail"]


def test_a_college_turns_agents_off_for_its_students(app_client, agents, college):  # noqa: F811
    org_id = college["id"]
    app_client.post("/organizations/join", headers=auth(), json={"join_code": college["join_code"]})
    view = app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"),
                          json={"enabled_agents": ["aptitude_agent", "codeforge_agent"]}).json()
    assert view["enabled_agents"] == ["aptitude_agent", "codeforge_agent"]
    me = app_client.get("/organizations/me", headers=auth()).json()["membership"]["organization"]
    assert me["enabled_agents"] == ["aptitude_agent", "codeforge_agent"] and me["slug"] == "anna-univ"
    call = {"action": "start_interview", "payload": {}}
    refused = app_client.post("/gateway/agents/mock_interview_agent/invoke", headers=auth(), json=call)
    assert refused.status_code == 403 and "college" in refused.json()["detail"]
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json={"action": "create_test", "payload": {}}).status_code == 200
    # Free bookkeeping still answers (college reports need it), and staff are not limited.
    assert app_client.post("/gateway/agents/mock_interview_agent/invoke", headers=auth(), json={"action": "get_student_summary", "payload": {}}).status_code == 200
    assert app_client.post("/gateway/agents/mock_interview_agent/invoke", headers=auth("admin"), json=call).status_code == 200
    # Choosing every agent again stores "all", so a new agent is on by default.
    every = app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json={"enabled_agents": list(org_routes.branding.AGENTS)})
    assert every.json()["enabled_agents"] is None


def test_a_sign_in_is_carried_to_the_college_address_once(app_client, college, database):
    made = app_client.post("/auth/handoff", headers=auth(), json={"slug": "anna-univ"})
    assert made.status_code == 201
    code = made.json()["code"]
    redeemed = app_client.post("/auth/handoff/redeem", json={"code": code})
    assert redeemed.status_code == 200 and redeemed.json()["user"]["id"] == "learner"
    assert app_client.post("/auth/handoff/redeem", json={"code": code}).status_code == 401
    # Expired codes do nothing; unknown addresses get none.
    second = app_client.post("/auth/handoff", headers=auth(), json={"slug": "anna-univ"}).json()["code"]
    with database() as session:
        session.query(AuthHandoff).update({"expires_at": datetime.utcnow() - timedelta(seconds=1)})
        session.commit()
    assert app_client.post("/auth/handoff/redeem", json={"code": second}).status_code == 401
    assert app_client.post("/auth/handoff", headers=auth(), json={"slug": "nobody"}).status_code == 404
    assert app_client.post("/auth/handoff", json={"slug": "anna-univ"}).status_code == 401


def test_a_college_sets_accessibility_for_its_subdomain(app_client, college, users):  # noqa: F811
    org_id = college["id"]
    settings = {"scale": "1.5", "line_height": "spacious", "letter_spacing": "normal", "contrast": "none",
                "colors": "custom", "custom_colors": {"text": "#FFFFFF", "background": "#101820", "accent": "#FEE715"},
                "cursor": "large", "reading_ruler": True, "hide_images": False}
    saved = app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json={"accessibility": settings})
    assert saved.status_code == 200, saved.text
    # Defaults and switches that are off are not stored; colours are kept lower case.
    expected = {"scale": "1.5", "line_height": "spacious", "colors": "custom", "cursor": "large", "reading_ruler": True,
                "custom_colors": {"text": "#ffffff", "background": "#101820", "accent": "#fee715"}}
    assert saved.json()["accessibility"] == expected
    assert app_client.get("/organizations/public/anna-univ").json()["accessibility"] == expected
    for bad in ({"scale": "9"}, {"contrast": "rainbow"}, {"colors": "custom"}, {"colors": "custom", "custom_colors": {"text": "red"}},
                {"sparkles": True}):
        assert app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json={"accessibility": bad}).status_code == 400, bad
    # A student cannot change it; all defaults clear it.
    assert app_client.put(f"/organizations/{org_id}/branding", headers=auth(), json={"accessibility": {}}).status_code == 403
    cleared = app_client.put(f"/organizations/{org_id}/branding", headers=auth("admin"), json={"accessibility": {"scale": "1"}})
    assert cleared.json()["accessibility"] is None
