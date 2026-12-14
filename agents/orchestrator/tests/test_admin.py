"""The platform admin API: admin-only, and accurate about users, money, agents and chats."""
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.admin import routes as admin
from app.auth.security import create_access_token
from app.models import AgentChatState, AgentRegistry, Conversation, ConversationMessage, Payment, User

NOW = datetime.utcnow()


@pytest.fixture
def api(database, monkeypatch):
    monkeypatch.setattr(admin, "get_session", database)
    app = FastAPI()
    app.include_router(admin.router)
    with TestClient(app) as client:
        yield client


def bearer(user_id):
    return {"authorization": "Bearer " + create_access_token(user_id)}


@pytest.fixture
def seeded(database):
    with database() as s:
        s.add_all([
            User(id="boss", name="Boss", email="boss@x.io", is_admin=True, token_balance=10, created_at=NOW - timedelta(days=90)),
            User(id="asha", name="Asha Rao", email="asha@x.io", mobile="99999", token_balance=120_000, created_at=NOW - timedelta(days=3)),
            User(id="ravi", name="Ravi K", email="ravi@x.io", token_balance=0, google_id="g1", created_at=NOW - timedelta(days=40)),
        ])
        s.flush()   # parents first: MySQL enforces the foreign keys (SQLite does not), and there are no relationships to order the inserts
        s.add_all([
            Payment(id="p1", user_id="asha", plan_id="basic", amount=49900, razorpay_order_id="o1", razorpay_payment_id="pay1", status="paid", created_at=NOW - timedelta(days=2), paid_at=NOW - timedelta(days=2)),
            Payment(id="p2", user_id="asha", plan_id="topup_100000", amount=10000, razorpay_order_id="o2", razorpay_payment_id="pay2", status="paid", created_at=NOW - timedelta(days=45), paid_at=NOW - timedelta(days=45)),
            Payment(id="p3", user_id="ravi", plan_id="standard", amount=99900, razorpay_order_id="o3", status="created", created_at=NOW - timedelta(days=1)),
        ])
        s.add_all([
            Conversation(id="c1", user_id="asha", agent_id="capstone-project", title="python", updated_at=NOW - timedelta(hours=1), updated_at_ms=1),
            Conversation(id="c2", user_id="asha", agent_id="leetcode", title="two sum", updated_at=NOW - timedelta(days=20), updated_at_ms=1),
            Conversation(id="c3", user_id="ravi", agent_id="capstone-project", title="gone", updated_at=NOW, updated_at_ms=1, deleted_at=NOW),
        ])
        s.flush()
        s.add_all([
            ConversationMessage(conversation_id="c1", user_id="asha", position=1, role="user", content="hello", display_time="10:00"),
            ConversationMessage(conversation_id="c1", user_id="asha", position=0, role="agent", content="hi there", display_time="09:59"),
            ConversationMessage(conversation_id="c2", user_id="asha", position=0, role="user", content="q", display_time="10:01"),
        ])
        s.add(AgentChatState(user_id="asha", agent_id="capstone", chat_id="c1", state={"step": "awaiting_submission"}))
        s.add_all([
            AgentRegistry(agent_name="capstone_project_agent", version="v1", endpoint="http://capstone:8000/api/invoke", description="Capstone",
                          input_schema={"properties": {"action": {"enum": ["health", "status"]}}}, output_schema={}, last_heartbeat=NOW),
            AgentRegistry(agent_name="old_agent", version="v1", endpoint="http://old/api", description="Old", input_schema={}, output_schema={},
                          last_heartbeat=NOW - timedelta(hours=3)),
        ])
        s.commit()


ENDPOINTS = ["/platform-admin/overview", "/platform-admin/users", "/platform-admin/users/asha", "/platform-admin/users/asha/conversations/c1",
             "/platform-admin/payments", "/platform-admin/agents"]


@pytest.mark.parametrize("url", ENDPOINTS)
def test_everything_needs_a_signed_in_administrator(api, seeded, url):
    assert api.get(url).status_code == 401
    assert api.get(url, headers=bearer("asha")).status_code == 403          # a normal user
    assert api.get(url, headers=bearer("nobody")).status_code == 403        # a token for a deleted account
    assert api.get(url, headers=bearer("boss")).status_code == 200


def test_overview_totals_money_users_tokens_and_agents(api, seeded):
    body = api.get("/platform-admin/overview", headers=bearer("boss")).json()
    assert body["users"] == {"total": 3, "new_7d": 1, "new_30d": 1, "admins": 1}
    revenue = body["revenue"]
    assert revenue["total"] == 599.0 and revenue["paid_count"] == 2 and revenue["paying_customers"] == 1
    assert revenue["last_30d"] == 499.0 and revenue["last_7d"] == 499.0          # the 45-day-old top-up is outside
    assert revenue["by_status"] == {"paid": 2, "created": 1}
    assert {e["label"]: e["amount"] for e in revenue["by_plan"]} == {"Basic plan": 499.0, "Coins top-up": 100.0}
    assert len(revenue["daily"]) == 30 and sum(d["amount"] for d in revenue["daily"]) == 499.0
    # Points at each account's rate (seeded accounts get the new-account rate, 2,000
    # tokens a point: 120,000 + 10 tokens). The old-price Basic plan and the top-up
    # predate points and sold none, so they count at the 3,000 rate balances had then.
    assert body["tokens"] == {
        "outstanding_balance": 120_010, "credited_by_payments": 600_000, "users_out_of_tokens": 1,
        "outstanding_points": 60.01, "points_sold": 200.0,
    }
    assert body["activity"]["conversations"] == 2 and body["activity"]["messages"] == 3 and body["activity"]["active_users_7d"] == 1
    assert {a["agent_id"]: (a["chats"], a["messages"]) for a in body["activity"]["by_agent"]} == {"capstone-project": (1, 2), "leetcode": (1, 1)}
    assert body["agents"] == {"registered": 2, "healthy": 1}
    assert body["recent_payments"][0]["email"] == "ravi@x.io"


def test_users_search_sort_and_page(api, seeded):
    def get(**query):
        return api.get("/platform-admin/users", params=query, headers=bearer("boss")).json()

    everyone = get()
    assert everyone["total"] == 3 and [u["id"] for u in everyone["users"]] == ["asha", "ravi", "boss"]     # newest first
    asha = everyone["users"][0]
    assert asha["paid_total"] == 599.0 and asha["chats"] == 2 and asha["agents_used"] == 2 and asha["token_balance"] == 120_000
    assert asha["points"] == 60.0
    # The billing plan, so the Job Agent's Users & plans tab can show it: a top-up
    # is not a plan, and an unpaid order does not make Ravi a Standard user.
    assert {u["id"]: u["plan_name"] for u in everyone["users"]} == {"asha": "Basic", "ravi": "Free", "boss": "Free"}
    assert [u["id"] for u in get(search="RAVI")["users"]] == ["ravi"]
    assert [u["id"] for u in get(search="99999")["users"]] == ["asha"]
    assert [u["id"] for u in get(sort="spent")["users"]][0] == "asha"
    assert [u["id"] for u in get(sort="balance")["users"]][0] == "ravi"
    page = get(limit=2, page=2)
    assert page["total"] == 3 and [u["id"] for u in page["users"]] == ["boss"]
    assert api.get("/platform-admin/users?limit=1000", headers=bearer("boss")).status_code == 422
    assert api.get("/platform-admin/users?sort=password", headers=bearer("boss")).status_code == 422


def test_user_detail_is_the_whole_story_of_one_user(api, seeded):
    body = api.get("/platform-admin/users/asha", headers=bearer("boss")).json()
    assert body["user"]["email"] == "asha@x.io" and "password" not in str(body).lower()
    assert body["totals"] == {"paid": 599.0, "payments": 2, "paid_payments": 2, "tokens_bought": 600_000, "points_bought": 200.0, "conversations": 2, "messages": 3}
    assert body["payments"][0]["label"] == "Basic plan" and body["payments"][0]["tokens"] == 500_000
    assert body["user"]["points"] == 60.0
    assert [c["id"] for c in body["conversations"]] == ["c1", "c2"] and body["conversations"][0]["messages"] == 2
    progress = body["agent_progress"]
    assert [(p["agent_id"], p["chat_id"], p["step"]) for p in progress] == [("capstone", "c1", "awaiting_submission")]
    assert api.get("/platform-admin/users/nope", headers=bearer("boss")).status_code == 404


def test_a_conversation_is_read_in_order_and_the_access_is_logged(api, seeded, caplog):
    with caplog.at_level("INFO"):
        body = api.get("/platform-admin/users/asha/conversations/c1", headers=bearer("boss")).json()
    assert [m["content"] for m in body["messages"]] == ["hi there", "hello"] and body["agent_id"] == "capstone-project"
    assert "admin boss viewed conversation c1 of user asha" in caplog.text
    assert api.get("/platform-admin/users/ravi/conversations/c1", headers=bearer("boss")).status_code == 404     # not that user's


def test_payments_filter_search_and_summary(api, seeded):
    def get(**query):
        return api.get("/platform-admin/payments", params=query, headers=bearer("boss")).json()

    everything = get()
    assert everything["total"] == 3 and everything["payments"][0]["id"] == "p3"                                 # newest first
    assert everything["summary"] == {"paid": {"count": 2, "amount": 599.0}, "created": {"count": 1, "amount": 999.0}}
    assert everything["paid_by_method"] == {"razorpay": {"count": 2, "amount": 599.0}, "manual": {"count": 0, "amount": 0.0, "value": 0.0}}
    assert {p["id"]: p["method"] for p in everything["payments"]} == {"p1": "razorpay", "p2": "razorpay", "p3": "razorpay"}
    assert [p["id"] for p in get(status="paid")["payments"]] == ["p1", "p2"]
    assert [p["id"] for p in get(search="ravi")["payments"]] == ["p3"]
    assert [p["id"] for p in get(search="pay2")["payments"]] == ["p2"]
    assert get(status="paid")["payments"][0]["email"] == "asha@x.io"


def test_paid_payments_without_a_razorpay_id_count_as_manual(api, seeded, database):
    with database() as session:
        session.add(Payment(id="p4", user_id="ravi", plan_id="standard", amount=99900, razorpay_order_id="manual-1", status="paid",
                            created_at=NOW, paid_at=NOW))
        session.commit()
    body = api.get("/platform-admin/payments", headers=bearer("boss")).json()
    assert body["paid_by_method"] == {"razorpay": {"count": 2, "amount": 599.0}, "manual": {"count": 1, "amount": 999.0, "value": 999.0}}
    assert body["summary"]["paid"] == {"count": 3, "amount": 1598.0}
    assert next(p for p in body["payments"] if p["id"] == "p4")["method"] == "manual"


def test_agents_show_health_actions_and_usage(api, seeded):
    body = api.get("/platform-admin/agents", headers=bearer("boss")).json()
    by_name = {a["agent_name"]: a for a in body["agents"]}
    assert by_name["capstone_project_agent"]["online"] is True and by_name["capstone_project_agent"]["actions"] == ["health", "status"]
    assert by_name["old_agent"]["online"] is False and by_name["old_agent"]["heartbeat_age_seconds"] >= 3 * 3600 - 5
    assert {u["agent_id"] for u in body["chat_usage"]} == {"capstone-project", "leetcode"}


def test_money_is_always_a_number_even_when_the_database_sums_to_a_decimal():
    from decimal import Decimal
    assert admin._rupees(Decimal("59900")) == 599.0 and isinstance(admin._rupees(Decimal("59900")), float)
    assert admin._rupees(None) == 0.0 and admin._rupees(49900) == 499.0


def test_platform_admins_see_enterprise_enquiries(api, seeded, database):
    from app.models import EnterpriseEnquiry

    with database() as session:
        session.add(EnterpriseEnquiry(organization="Anna University", organization_type="college", contact_name="Priya",
                                      email="p@anna.edu", phone="9876543210", learners=500, emailed=True))
        session.commit()
    body = api.get("/platform-admin/enterprise-enquiries", headers=bearer("boss")).json()
    assert body["total"] == 1 and body["enquiries"][0]["organization"] == "Anna University" and body["enquiries"][0]["emailed"] is True
    assert api.get("/platform-admin/enterprise-enquiries", headers=bearer("asha")).status_code == 403


def test_admin_granted_payments_marked_manual_count_as_manual(api, seeded, database):
    """Coins granted by an admin carry razorpay ids like manual_grant / manual_<n>."""
    with database() as session:
        session.add(Payment(id="p5", user_id="ravi", plan_id="standard", amount=0, razorpay_order_id="manual_1793168000",
                            razorpay_payment_id="manual_grant", status="paid", created_at=NOW, paid_at=NOW))
        session.commit()
    body = api.get("/platform-admin/payments", headers=bearer("boss")).json()
    # Recorded at 0, but worth the Standard plan's price + GST.
    assert body["paid_by_method"] == {"razorpay": {"count": 2, "amount": 599.0}, "manual": {"count": 1, "amount": 0.0, "value": 942.82}}
    p5 = next(p for p in body["payments"] if p["id"] == "p5")
    assert p5["method"] == "manual" and p5["value"] == 942.82


def test_payments_filter_by_type_and_export_the_same_rows(api, seeded, database):
    with database() as session:
        session.add(Payment(id="p5", user_id="ravi", plan_id="basic", amount=0, razorpay_order_id="manual_1793168000",
                            status="paid", created_at=NOW, paid_at=NOW))
        session.add(Payment(id="p6", user_id="ravi", plan_id="org_coins", amount=0, razorpay_order_id="manual_org_abc",
                            razorpay_payment_id="manual_org_abc", status="paid", created_at=NOW, paid_at=NOW))
        session.commit()

    def ids(**query):
        return {p["id"] for p in api.get("/platform-admin/payments", params=query, headers=bearer("boss")).json()["payments"]}

    assert ids(method="manual") == {"p5", "p6"}
    # Razorpay: paid through checkout, and orders still awaiting payment.
    assert ids(method="razorpay") == {"p1", "p2", "p3"}
    assert ids(method="razorpay", status="paid") == {"p1", "p2"}
    assert len(ids()) == 5
    assert api.get("/platform-admin/payments", params={"method": "cash"}, headers=bearer("boss")).status_code == 422
    body = api.get("/platform-admin/payments", headers=bearer("boss")).json()
    assert body["paid_by_method"]["manual"] == {"count": 2, "amount": 0.0, "value": 470.82}   # org coins have no plan price

    export = api.get("/platform-admin/payments/export", params={"method": "manual"}, headers=bearer("boss"))
    assert export.status_code == 200 and export.headers["content-type"].startswith("text/csv")
    assert 'filename="skilldara-payments-manual-' in export.headers["content-disposition"]
    lines = export.text.lstrip("\ufeff").strip().splitlines()
    assert lines[0].startswith("Email,Name,For,Type,Status") and len(lines) == 3
    assert all(",Manual,paid," in line for line in lines[1:]) and any("470.82" in line for line in lines[1:])
    assert api.get("/platform-admin/payments/export", headers=bearer("asha")).status_code == 403


def test_boss_reports_count_each_learner_and_each_agent(api, seeded, database):
    from app.models import BossIssueReport

    with database() as session:
        session.add_all([
            BossIssueReport(id="b1", user_id="asha", category="other", agent_id="mock-interview", message="a", created_at=NOW),
            BossIssueReport(id="b2", user_id="asha", category="other", agent_id="mock-interview", message="b", created_at=NOW,
                            status="solved"),
            BossIssueReport(id="b3", user_id="asha", category="score", agent_id="aptitude", message="c", created_at=NOW),
            BossIssueReport(id="b4", user_id="ravi", category="other", agent_id="mock-interview", message="d", created_at=NOW),
        ])
        session.commit()
    body = api.get("/platform-admin/boss-reports", headers=bearer("boss")).json()
    assert len(body["reports"]) == 4
    asha, ravi = body["by_user"]
    assert (asha["email"], asha["reports"], asha["open"], asha["agents"]) == ("asha@x.io", 3, 2, ["aptitude", "mock-interview"])
    assert (ravi["email"], ravi["reports"], ravi["open"]) == ("ravi@x.io", 1, 1)
    mock, aptitude = body["by_agent"]
    assert (mock["agent_id"], mock["reports"], mock["open"], mock["learners"]) == ("mock-interview", 3, 2, 2)
    assert (aptitude["agent_id"], aptitude["reports"], aptitude["learners"]) == ("aptitude", 1, 1)


def test_a_users_page_shows_every_coin_spent_even_without_chats(api, seeded, database):
    from app.models import TokenUsageEvent

    with database() as session:
        session.add_all([
            TokenUsageEvent(user_id="ravi", agent_name="voice", action="speak", tokens=4000, created_at=NOW - timedelta(minutes=2)),
            TokenUsageEvent(user_id="ravi", agent_name="boss", action="chat", tokens=2000, created_at=NOW - timedelta(minutes=1)),
            TokenUsageEvent(user_id="ravi", agent_name="voice", action="speak", tokens=2000, created_at=NOW),
            TokenUsageEvent(user_id="asha", agent_name="boss", action="chat", tokens=999, created_at=NOW),
        ])
        session.commit()
    body = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()
    assert [(u["agent_name"], u["tokens"]) for u in body["usage"]] == [("voice", 2000), ("boss", 2000), ("voice", 4000)]
    assert body["usage_by_agent"][0]["agent_name"] == "voice" and body["usage_by_agent"][0]["uses"] == 2
    assert body["usage_by_agent"][0]["tokens"] == 6000 and body["usage_by_agent"][0]["points"] > 0


def test_the_admin_gives_one_user_coins(api, seeded, database):
    before = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()["user"]["points"]
    done = api.post("/platform-admin/users/ravi/coins", headers=bearer("boss"), json={"coins": 50})
    assert done.status_code == 200 and done.json()["coins"] == 50
    body = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()
    assert round(body["user"]["points"] - before, 2) == 50
    grant = next(p for p in body["payments"] if p["plan_id"] == "admin_coins")
    assert grant["label"] == "Coins from SkillDARA" and grant["amount"] == 0 and grant["points"] == 50 and grant["status"] == "paid"
    assert grant["razorpay_order_id"].startswith("manual_admin_")
    # Only a platform admin, a real user and a sensible amount.
    assert api.post("/platform-admin/users/ravi/coins", headers=bearer("asha"), json={"coins": 50}).status_code == 403
    assert api.post("/platform-admin/users/nobody/coins", headers=bearer("boss"), json={"coins": 50}).status_code == 404
    assert api.post("/platform-admin/users/ravi/coins", headers=bearer("boss"), json={"coins": 0}).status_code == 422


def test_the_admin_changes_one_users_plan(api, seeded, database):
    before = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()["user"]["points"]
    done = api.put("/platform-admin/users/ravi/plan", headers=bearer("boss"), json={"plan": "standard", "give_coins": True})
    assert done.status_code == 200 and done.json()["plan_name"] == "Standard" and done.json()["coins"] == 500
    body = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()
    assert body["user"]["plan"] == "standard" and round(body["user"]["points"] - before, 2) == 500
    assert {"id": "lifetime", "name": "SkillDARA AI Agents", "points": 3000} in body["plans"]
    # Lifetime without its coins: the plan changes, the balance does not.
    with database() as s:       # MySQL DATETIME has no fractions: keep the rows' order clear
        s.query(Payment).filter_by(user_id="ravi", plan_id="standard").update({"paid_at": NOW - timedelta(minutes=2)})
        s.commit()
    assert api.put("/platform-admin/users/ravi/plan", headers=bearer("boss"), json={"plan": "lifetime", "give_coins": False}).status_code == 200
    body = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()
    assert body["user"]["plan"] == "lifetime" and round(body["user"]["points"] - before, 2) == 500
    # Back to Free: the older plan payments stay, a new row ends the plan.
    with database() as s:
        s.query(Payment).filter_by(user_id="ravi", plan_id="lifetime").update({"paid_at": NOW - timedelta(minutes=1)})
        s.commit()
    assert api.put("/platform-admin/users/ravi/plan", headers=bearer("boss"), json={"plan": "free"}).json()["plan_name"] == "Free"
    body = api.get("/platform-admin/users/ravi", headers=bearer("boss")).json()
    assert body["user"]["plan"] == "free" and {"standard", "lifetime", "admin_free"} <= {p["plan_id"] for p in body["payments"]}
    assert api.put("/platform-admin/users/ravi/plan", headers=bearer("boss"), json={"plan": "gold"}).status_code == 400
    assert api.put("/platform-admin/users/ravi/plan", headers=bearer("asha"), json={"plan": "basic"}).status_code == 403
    assert api.put("/platform-admin/users/nobody/plan", headers=bearer("boss"), json={"plan": "basic"}).status_code == 404


# --- deleting a user (platform admin) ------------------------------------------

@pytest.fixture
def agents_erased(monkeypatch):
    """Every agent and the job service answer delete_user_data; records who was erased."""
    from app import agent_data, job_data

    calls = []
    monkeypatch.setattr(agent_data, "delete_user_data", lambda user_id, email: calls.append(("agents", user_id, email)))
    monkeypatch.setattr(job_data, "delete_user_data", lambda user_id: calls.append(("jobs", user_id)))
    return calls


def test_the_admin_deletes_a_user_after_typing_their_email(api, seeded, database, agents_erased, caplog):
    wrong = api.request("DELETE", "/platform-admin/users/asha", headers=bearer("boss"), json={"confirm_email": "ravi@x.io"})
    assert wrong.status_code == 400 and "does not match" in wrong.json()["detail"]
    assert agents_erased == []
    done = api.request("DELETE", "/platform-admin/users/asha", headers=bearer("boss"), json={"confirm_email": " ASHA@x.io "})
    assert done.status_code == 204
    assert agents_erased == [("agents", "asha", "asha@x.io"), ("jobs", "asha")]
    with database() as s:
        assert s.get(User, "asha") is None
        assert s.query(Conversation).filter_by(user_id="asha").count() == 0
        # Payment records stay (tax law), as for a self-deletion.
        assert s.get(Payment, "p1") is not None
    assert "deleted user account asha" in caplog.text
    assert api.get("/platform-admin/users/asha", headers=bearer("boss")).status_code == 404


def test_admins_cannot_be_deleted_and_only_admins_can_delete(api, seeded, agents_erased):
    assert api.request("DELETE", "/platform-admin/users/boss", headers=bearer("boss"), json={"confirm_email": "boss@x.io"}).status_code == 400
    assert api.request("DELETE", "/platform-admin/users/ravi", headers=bearer("asha"), json={"confirm_email": "ravi@x.io"}).status_code == 403
    assert api.request("DELETE", "/platform-admin/users/nobody", headers=bearer("boss"), json={"confirm_email": "x@x.io"}).status_code == 404
    assert agents_erased == []


def test_a_colleges_only_owner_is_not_deleted(api, seeded, database, agents_erased):
    from app.models import Organization, OrganizationMember

    with database() as s:
        s.add(Organization(id="o1", name="ABC College", join_code="ABCD1234"))
        s.flush()
        s.add(OrganizationMember(organization_id="o1", user_id="asha", role="owner"))
        s.commit()
    refused = api.request("DELETE", "/platform-admin/users/asha", headers=bearer("boss"), json={"confirm_email": "asha@x.io"})
    assert refused.status_code == 409 and "only owner" in refused.json()["detail"]
    assert agents_erased == []


def test_nothing_is_deleted_when_an_agent_cannot_be_reached(api, seeded, database, monkeypatch):
    from app import agent_data

    def unavailable(user_id, email):
        raise agent_data.AgentDataUnavailable("The aptitude agent did not answer.")

    monkeypatch.setattr(agent_data, "delete_user_data", unavailable)
    response = api.request("DELETE", "/platform-admin/users/asha", headers=bearer("boss"), json={"confirm_email": "asha@x.io"})
    assert response.status_code == 503 and "was not deleted" in response.json()["detail"]
    with database() as s:
        assert s.get(User, "asha") is not None
