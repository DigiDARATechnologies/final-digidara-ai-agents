"""Many colleges on one platform: one college can never reach another's data,
every agent call and charge carries the learner's college (taken from the
membership, never the browser), each college has its own calls-per-minute cap,
and the platform admin sees spend per college."""
import pytest

from app.models import OrganizationMember, TokenUsageEvent, User
from test_phase2 import _make_org, agents, app_client, auth, users  # noqa: F401 - fixtures

pytestmark = pytest.mark.usefixtures("users")


@pytest.fixture
def two_colleges(app_client, database, users):  # noqa: F811
    """College A ("admin" owns it, "learner" is a student) and college B
    ("admin2" owns it)."""
    with database() as session:
        session.add(User(id="admin2", name="Second Admin", email="admin2@example.test", email_verified=True,
                         token_balance=1000, password_hash="x"))
        session.commit()
    org_a = _make_org(app_client)["organization"]
    joined = app_client.post("/organizations/join", headers=auth(), json={"join_code": org_a["join_code"]})
    assert joined.status_code == 200, joined.text
    created = app_client.post("/organizations/platform", headers=auth("platform"), json={
        "name": "Other College", "kind": "college", "admin_email": "admin2@example.test"})
    assert created.status_code == 201, created.text
    org_b = app_client.get("/organizations/me", headers=auth("admin2")).json()["membership"]["organization"]
    with database() as session:
        member_a = session.query(OrganizationMember).filter_by(user_id="learner").one()
        return {"a": org_a["id"], "b": org_b["id"], "member_a": member_a.id}


def test_an_admin_of_another_college_is_refused_everywhere(app_client, two_colleges):
    a, member = two_colleges["a"], two_colleges["member_a"]
    other = auth("admin2")
    reads = [
        f"/organizations/{a}/summary", f"/organizations/{a}/analytics", f"/organizations/{a}/members",
        f"/organizations/{a}/members/{member}/detail", f"/organizations/{a}/members/{member}/conversations/any",
        f"/organizations/{a}/access-log", f"/organizations/{a}/assistant/history", f"/organizations/{a}/codes",
        f"/organizations/{a}/options", f"/organizations/{a}/staff", f"/organizations/{a}/roster",
        f"/organizations/{a}/roster/template", f"/organizations/{a}/requests",
    ]
    for path in reads:
        response = app_client.get(path, headers=other)
        assert response.status_code in (403, 404), (path, response.status_code)

    writes = [
        ("post", f"/organizations/{a}/codes", {"label": "x"}),
        ("post", f"/organizations/{a}/options", {"kind": "department", "value": "CSE"}),
        ("post", f"/organizations/{a}/members", {"members": [{"name": "X", "email": "x@example.test"}]}),
        ("patch", f"/organizations/{a}/members/{member}", {"external_id": "1"}),
        ("put", f"/organizations/{a}/members/{member}/levels/aptitude_agent", {"level": "hard"}),
        ("post", f"/organizations/{a}/members/{member}/readiness", None),
        ("put", f"/organizations/{a}/members/{member}/staff", {"staff_member_id": None}),
        ("post", f"/organizations/{a}/staff", {"name": "S", "email": "s@example.test"}),
        ("post", f"/organizations/{a}/join-code", None),
        ("post", f"/organizations/{a}/assistant", {"message": "list students", "filters": {}}),
        ("delete", f"/organizations/{a}/assistant/history", None),
        ("delete", f"/organizations/{a}/members/{member}", None),
    ]
    for method, path, body in writes:
        kwargs = {"headers": other}
        if body is not None:
            kwargs["json"] = body
        response = getattr(app_client, method)(path, **kwargs)
        assert response.status_code in (403, 404), (method, path, response.status_code)

    # College A's student is untouched.
    assert app_client.get("/organizations/me", headers=auth()).json()["membership"]["organization"]["id"] == a


def test_a_member_id_from_another_college_is_not_found(app_client, two_colleges):
    """Even with their own college's id in the path, admin2 cannot reach
    college A's student by member id."""
    b, member = two_colleges["b"], two_colleges["member_a"]
    other = auth("admin2")
    assert app_client.get(f"/organizations/{b}/members/{member}/detail", headers=other).status_code == 404
    assert app_client.patch(f"/organizations/{b}/members/{member}", headers=other, json={"external_id": "1"}).status_code == 404
    assert app_client.delete(f"/organizations/{b}/members/{member}", headers=other).status_code == 404


def test_agent_calls_and_charges_carry_the_college(app_client, agents, two_colleges, database):  # noqa: F811
    response = app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(),
                               json={"action": "create_test", "payload": {}, "learner": {"organization_id": "forged"}})
    assert response.status_code == 200
    _, body, _ = agents.calls[-1]
    assert body["learner"]["organization_id"] == two_colleges["a"]
    with database() as session:
        event = session.query(TokenUsageEvent).filter_by(user_id="learner").one()
        assert event.organization_id == two_colleges["a"]


def test_a_learner_on_their_own_has_no_college(app_client, agents, database):  # noqa: F811
    app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth("other"), json={"action": "create_test", "payload": {}})
    _, body, _ = agents.calls[-1]
    assert body["learner"]["organization_id"] is None
    with database() as session:
        assert session.query(TokenUsageEvent).filter_by(user_id="other").one().organization_id is None


def test_each_college_has_its_own_calls_per_minute(app_client, agents, two_colleges):  # noqa: F811
    a = two_colleges["a"]
    saved = app_client.patch(f"/organizations/platform/{a}", headers=auth("platform"), json={"calls_per_minute": 2})
    assert saved.status_code == 200 and saved.json()["calls_per_minute"] == 2
    call = {"action": "dashboard", "payload": {}}
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json=call).status_code == 200
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth("admin"), json=call).status_code == 200
    # The college's third call this minute (by any of its people) waits.
    limited = app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json=call)
    assert limited.status_code == 429 and "college" in limited.json()["detail"]
    # Another college, and learners on their own, are not affected.
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth("admin2"), json=call).status_code == 200
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth("other"), json=call).status_code == 200


def test_only_the_platform_admin_sets_calls_per_minute(app_client, two_colleges):
    a = two_colleges["a"]
    assert app_client.patch(f"/organizations/platform/{a}", headers=auth("admin"), json={"calls_per_minute": 99999}).status_code == 403
    listed = {org["id"]: org for org in app_client.get("/organizations/all", headers=auth("platform")).json()}
    assert listed[a]["calls_per_minute"] == 0


def test_platform_admin_sees_spend_per_college(app_client, agents, two_colleges):  # noqa: F811
    app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json={"action": "create_test", "payload": {}})
    app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth("other"), json={"action": "create_test", "payload": {}})
    rows = app_client.get("/platform-admin/openai-tokens", headers=auth("platform")).json()["by_organization"]
    by_name = {row["name"]: row for row in rows}
    assert by_name["Anna University"]["organization_id"] == two_colleges["a"]
    assert by_name["Anna University"]["tokens"] > 0 and by_name["Anna University"]["calls"] == 1
    assert by_name["Learners on their own"]["calls"] == 1
    assert "Other College" not in by_name
    assert app_client.get("/platform-admin/openai-tokens", headers=auth("admin")).status_code == 403
