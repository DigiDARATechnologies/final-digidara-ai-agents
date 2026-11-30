"""Seat licences: a college buys seats online or by bank transfer, each seat
gets college coins every month (spent before the student's own, reset
monthly, gone when they leave or the licence ends), seats are enforced,
and colleges with no licence work as before."""
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.auth import routes as auth_routes
from app.billing import routes as billing
from app.gateway import routes as gateway
from app.models import MonitorState, OrgCoinAllowance, OrgLicence, Payment, User
from app.organizations import licences
from app.organizations import routes as org_routes
from app.organizations.coins import TOKENS_PER_COIN
from app.rate_limit import limiter
from app.registry import routes as registry_routes
from test_billing import KEY_ID, KEY_SECRET, captured, razorpay_ok, signature
from test_phase2 import _make_org, agents, auth, users  # noqa: F401 - fixtures

ALLOWANCE = int(licences.COINS_PER_SEAT * TOKENS_PER_COIN)


@pytest.fixture
def app_client(database, monkeypatch):
    from app.admin import routes as admin_routes

    monkeypatch.setenv("RAZORPAY_KEY_ID", KEY_ID)
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", KEY_SECRET)
    monkeypatch.setattr(admin_routes, "get_session", database)
    monkeypatch.setattr(billing, "get_session", database)
    limiter.reset()
    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    for module in (registry_routes, gateway, org_routes, auth_routes, admin_routes, billing):
        app.include_router(module.router)
    with TestClient(app) as client:
        yield client


@pytest.fixture
def college(app_client, users):  # noqa: F811
    """"admin" owns the college; "learner" is a student in it."""
    org = _make_org(app_client)["organization"]
    assert app_client.post("/organizations/join", headers=auth(), json={"join_code": org["join_code"]}).status_code == 200
    return org


def user_row(database, user_id="learner") -> User:
    with database() as session:
        return session.get(User, user_id)


def buy_online(app_client, monkeypatch, org_id, seats=50, months=12, order_id="order_lic"):
    razorpay_ok(monkeypatch, order_id)
    order = app_client.post(f"/organizations/{org_id}/licence/order", headers=auth("admin"),
                            json={"seats": seats, "months": months, "gstin": "33abcde1234f1z5"})
    assert order.status_code == 201, order.text
    captured(monkeypatch, order_id, order.json()["amount"])
    verified = app_client.post("/billing/verify", headers=auth("admin"), json={
        "razorpay_order_id": order_id, "razorpay_payment_id": "pay_lic", "razorpay_signature": signature(order_id, "pay_lic")})
    assert verified.status_code == 200, verified.text
    return order.json()


def test_a_college_with_no_licence_works_as_before(app_client, college, database):
    body = app_client.get(f"/organizations/{college['id']}/licence", headers=auth("admin")).json()
    assert body["state"] == "none" and body["seats"] is None and body["students"] == 1
    assert user_row(database).org_token_balance == 0
    # No seat limit: another listed student joins.
    assert app_client.post("/organizations/join", headers=auth("other"), json={"join_code": college["join_code"]}).status_code == 200


def test_the_price_is_seats_times_the_seat_price_plus_gst(app_client, college):
    quote = app_client.post(f"/organizations/{college['id']}/licence/quote", headers=auth("admin"),
                            json={"seats": 50, "months": 12}).json()
    assert quote["subtotal"] == 50 * licences.SEAT_PRICE[12]
    assert quote["gst"] == round(quote["subtotal"] * 0.18) and quote["total"] == quote["subtotal"] + quote["gst"]
    too_few = app_client.post(f"/organizations/{college['id']}/licence/quote", headers=auth("admin"),
                              json={"seats": licences.MIN_SEATS - 1, "months": 12})
    assert too_few.status_code == 400
    assert app_client.post(f"/organizations/{college['id']}/licence/quote", headers=auth("admin"),
                           json={"seats": 50, "months": 3}).status_code == 400


def test_only_the_colleges_owner_or_admins_can_buy(app_client, college, monkeypatch):
    razorpay_ok(monkeypatch)
    body = {"seats": 50, "months": 6}
    assert app_client.post(f"/organizations/{college['id']}/licence/order", headers=auth(), json=body).status_code == 403
    assert app_client.post(f"/organizations/{college['id']}/licence/order", headers=auth("other"), json=body).status_code == 403
    assert app_client.get(f"/organizations/{college['id']}/licence", headers=auth()).status_code == 403


def test_buying_online_switches_the_licence_on_once_and_gives_college_coins(app_client, college, monkeypatch, database):
    order = buy_online(app_client, monkeypatch, college["id"], seats=50, months=12)
    assert order["amount"] == round(50 * licences.SEAT_PRICE[12] * 1.18)
    body = app_client.get(f"/organizations/{college['id']}/licence", headers=auth("admin")).json()
    assert body["state"] == "active" and body["seats"] == 50 and body["current"]["paid_online"] is True
    ends = datetime.fromisoformat(body["current"]["ends_at"])
    assert 360 <= (ends - datetime.utcnow()).days <= 366
    learner = user_row(database)
    assert learner.org_token_balance == ALLOWANCE
    # The payer got no coins: a licence is not a coin purchase.
    assert user_row(database, "admin").token_balance == 1000
    # Verifying again (or the webhook arriving too) changes nothing.
    again = app_client.post("/billing/verify", headers=auth("admin"), json={
        "razorpay_order_id": "order_lic", "razorpay_payment_id": "pay_lic", "razorpay_signature": signature("order_lic", "pay_lic")})
    assert again.status_code == 200
    with database() as session:
        assert session.query(OrgLicence).filter_by(status="paid").count() == 1
        assert session.query(OrgCoinAllowance).count() == 1
        payment = session.query(Payment).filter_by(plan_id="org_licence").one()
        assert payment.customer_gstin == "33ABCDE1234F1Z5"
    invoice = app_client.get(f"/billing/invoices/{payment.id}", headers=auth("admin"))
    assert invoice.status_code == 200 and invoice.headers["content-type"] == "application/pdf"


def test_a_renewal_starts_when_the_current_licence_ends(app_client, college, monkeypatch):
    first = licences.record_offline(college["id"], 20, 6, "NEFT 1", "platform")
    second = licences.record_offline(college["id"], 30, 12, "NEFT 2", "platform")
    assert second["starts_at"] == first["ends_at"]
    body = app_client.get(f"/organizations/{college['id']}/licence", headers=auth("admin")).json()
    assert body["seats"] == 20 and body["valid_until"] == second["ends_at"] and len(body["history"]) == 2


def test_seats_are_enforced_for_students_only(app_client, college):
    licences.record_offline(college["id"], 1, 6, "pilot", "platform")
    joined = app_client.post("/organizations/join", headers=auth("other"), json={"join_code": college["join_code"]})
    assert joined.status_code == 409 and "seat" in joined.json()["detail"]


def test_college_coins_are_spent_first_and_the_students_own_after(app_client, agents, college, database):  # noqa: F811
    licences.record_offline(college["id"], 50, 12, "NEFT", "platform")
    call = {"action": "create_test", "payload": {}}
    assert app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json=call).status_code == 200
    learner = user_row(database)
    assert learner.org_token_balance == ALLOWANCE - gateway.TOKEN_COST_PER_CALL and learner.token_balance == 1000
    with database() as session:
        session.query(User).filter_by(id="learner").update({"org_token_balance": 40})
        session.commit()
    app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json=call)
    learner = user_row(database)
    assert learner.org_token_balance == 0 and learner.token_balance == 1000 - (gateway.TOKEN_COST_PER_CALL - 40)


def test_a_student_with_only_college_coins_can_use_the_agents(app_client, agents, college, database):  # noqa: F811
    licences.record_offline(college["id"], 50, 12, "NEFT", "platform")
    with database() as session:
        session.query(User).filter_by(id="learner").update({"token_balance": 0})
        session.commit()
    response = app_client.post("/gateway/agents/aptitude_agent/invoke", headers=auth(), json={"action": "create_test", "payload": {}})
    assert response.status_code == 200
    balance = app_client.get("/billing/token-balance", headers=auth()).json()
    assert balance["own_points"] == 0 and balance["college_points"] > 0 and balance["points"] == balance["college_points"]


def test_leaving_takes_only_the_college_coins(app_client, college, database):
    licences.record_offline(college["id"], 50, 12, "NEFT", "platform")
    assert user_row(database).org_token_balance == ALLOWANCE
    assert app_client.delete("/organizations/me", headers=auth()).status_code in (200, 204)
    learner = user_row(database)
    assert learner.org_token_balance == 0 and learner.token_balance == 1000


def test_college_coins_reset_each_month_without_carry_over(college, database):
    licences.record_offline(college["id"], 50, 12, "NEFT", "platform")
    with database() as session:
        session.query(User).filter_by(id="learner").update({"org_token_balance": 7})
        session.commit()
    next_month = licences.add_months(datetime.utcnow(), 1)
    assert licences.grant_month(college["id"], now=next_month) == 1
    assert user_row(database).org_token_balance == ALLOWANCE
    # Once per month: a second run that month does nothing.
    assert licences.grant_month(college["id"], now=next_month) == 0


def test_reminders_then_grace_then_the_college_coins_stop(app_client, college, database):
    licence = licences.record_offline(college["id"], 50, 6, "NEFT", "platform")
    ends = datetime.fromisoformat(licence["ends_at"])
    # Five days left: one reminder (the 7-day one), not the 30-day one as well.
    assert licences.run_due(now=ends - timedelta(days=5))["reminders"] == 1
    assert licences.run_due(now=ends - timedelta(days=4))["reminders"] == 0
    assert licences.run_due(now=ends - timedelta(hours=12))["reminders"] == 1
    with database() as session:
        keys = {row.key for row in session.query(MonitorState).filter(MonitorState.key.like("licence_reminder:%"))}
        assert len(keys) == 3
    # In grace: still has seats and coins.
    assert licences.run_due(now=ends + timedelta(days=3))["ended"] == 0
    assert user_row(database).org_token_balance == ALLOWANCE
    # After grace: college coins stop; the student, the licence history and
    # their own coins stay.
    assert licences.run_due(now=ends + timedelta(days=licences.GRACE_DAYS, hours=1))["ended"] == 1
    learner = user_row(database)
    assert learner.org_token_balance == 0 and learner.token_balance == 1000
    with database() as session:
        state = licences.current(session, college["id"], ends + timedelta(days=licences.GRACE_DAYS, hours=1))[1]
    assert state == "expired"
    body = app_client.get(f"/organizations/{college['id']}/licence", headers=auth("admin")).json()
    assert len(body["history"]) == 1


def test_platform_admin_records_a_transfer_and_sets_a_negotiated_price(app_client, college):
    org_id = college["id"]
    body = {"seats": 25, "months": 12, "reference": "NEFT UTR 123"}
    assert app_client.post(f"/organizations/platform/{org_id}/licences", headers=auth("admin"), json=body).status_code == 403
    recorded = app_client.post(f"/organizations/platform/{org_id}/licences", headers=auth("platform"), json=body)
    assert recorded.status_code == 201 and recorded.json()["reference"] == "NEFT UTR 123"
    priced = app_client.put(f"/organizations/platform/{org_id}/licence-prices", headers=auth("platform"),
                            json={"price_12m": 40000, "coins_per_seat": 150})
    assert priced.status_code == 200 and priced.json()["prices"]["negotiated"] is True
    quote = app_client.post(f"/organizations/{org_id}/licence/quote", headers=auth("admin"), json={"seats": 10, "months": 12}).json()
    assert quote["seat_price"] == 40000 and quote["coins_per_seat"] == 150
    listed = {org["id"]: org for org in app_client.get("/organizations/all", headers=auth("platform")).json()}
    assert listed[org_id]["licence"]["state"] == "active" and listed[org_id]["licence"]["seats"] == 25
