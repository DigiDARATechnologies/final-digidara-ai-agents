"""Demo staff and students for an organization's dashboards, and removing them again."""
from app.models import OrganizationMember, User
from app.organizations import demo_seed
from test_phase2 import _make_org, app_client, auth, users  # noqa: F401 - fixtures


def test_demo_data_fills_the_dashboards_and_comes_out_again(app_client, users, database):  # noqa: F811
    org = _make_org(app_client)
    org_id = org["organization"]["id"]
    result = demo_seed.seed("admin@example.test", staff_count=2, students_per_staff=4, password="Demo@1234")
    assert (result["staff"], result["students"], result["password"]) == (2, 4 * 2, "Demo@1234")
    # Running it again adds nothing twice.
    assert demo_seed.seed("admin@example.test", 2, 4, "Demo@1234")["students"] == 0

    analytics = app_client.get(f"/organizations/{org_id}/analytics", headers=auth("admin")).json()
    assert analytics["totals"]["learners"] >= 8
    members = app_client.get(f"/organizations/{org_id}/members", headers=auth("admin")).json()
    demo = [m for m in members if m["email"].endswith(demo_seed.DEMO_DOMAIN) and m["role"] == "member"]
    assert len(demo) == 8 and any((m.get("readiness") or {}).get("overall") for m in demo)

    # Each demo staff member sees only their own four students.
    with database() as session:
        staff_id = session.query(User.id).filter(User.email.like(f"staff1.%@{demo_seed.DEMO_DOMAIN}")).scalar()
    theirs = app_client.get(f"/organizations/{org_id}/members", headers=auth(staff_id)).json()
    assert len([m for m in theirs if m["role"] == "member"]) == 4

    # Only an owner's or admin's email works; the real accounts stay when removing.
    try:
        demo_seed.seed("learner@example.test")
        raise AssertionError("a student's email must not seed")
    except demo_seed.SeedError:
        pass
    assert demo_seed.remove("admin@example.test")["removed_accounts"] == 10
    with database() as session:
        assert session.query(User).filter(User.email.like(f"%@{demo_seed.DEMO_DOMAIN}")).count() == 0
        assert session.query(OrganizationMember).filter_by(organization_id=org_id, user_id="admin").count() == 1
