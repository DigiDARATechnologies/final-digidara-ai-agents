"""Seat licences: how a college buys SkillDARA.

A college buys seats for 6 or 12 months. Each seat is one student (staff and
admins need none) and gets coins every month. College coins sit in
users.org_token_balance, apart from what a student bought themselves: they
are spent first, reset to the seat allowance each month (no carry-over, so a
college's AI cost is known in advance) and taken away when the student leaves
or the licence ends -- nothing else is touched, and no record is removed.

Paying: the college owner or an admin pays online in the same Razorpay
checkout as student plans (a `payments` row with plan "org_licence" is linked
to an `org_licences` row; billing/routes.py switches the licence on when
Razorpay confirms), or the platform admin records a bank transfer.

Lifecycle (run_due, from the ten-minute monitoring cycle): monthly coins,
reminder emails 30, 7 and 1 days before the end, a GRACE_DAYS grace period,
then the college coins stop. A college that never bought a licence works
exactly as before: no seat limit, no college coins.

Prices are placeholders until SkillDARA sets them: change the env vars below,
or set a negotiated price on one college (organizations.licence_price_*).
"""
from __future__ import annotations

import calendar
import html
import logging
import os
import smtplib
import ssl
from datetime import datetime, timedelta
from email.message import EmailMessage

import httpx
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app import db
from app.billing.plans import GST_RATE_PERCENT
from app.models import (
    MonitorState, Organization, OrganizationMember, OrgCoinAllowance, OrgLicence, Payment, User,
)
from app.organizations.coins import TOKENS_PER_COIN

logger = logging.getLogger("orchestrator.organizations.licences")

PLAN_ID = "org_licence"
# Price per seat before GST, in paise (Razorpay's unit): 30000 = INR 300.
SEAT_PRICE = {
    6: int(os.environ.get("COLLEGE_SEAT_PRICE_6M", "30000")),
    12: int(os.environ.get("COLLEGE_SEAT_PRICE_12M", "50000")),
}
COINS_PER_SEAT = int(os.environ.get("COLLEGE_COINS_PER_SEAT", "100"))
MIN_SEATS = int(os.environ.get("COLLEGE_MIN_SEATS", "10"))
MAX_SEATS = 100_000
GRACE_DAYS = 7
REMINDER_DAYS = (30, 7, 1)
PENDING, PAID = "pending", "paid"
ACTIVE, GRACE, EXPIRED, NONE = "active", "grace", "expired", "none"


class LicenceError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


# --- prices ------------------------------------------------------------------

def prices_for(org: Organization) -> dict:
    """This college's price per seat (paise, before GST) for 6 and 12 months,
    and coins per seat each month: its negotiated price, else the list."""
    return {
        "seat_price": {6: org.licence_price_6m or SEAT_PRICE[6], 12: org.licence_price_12m or SEAT_PRICE[12]},
        "coins_per_seat": org.licence_coins_per_seat or COINS_PER_SEAT,
        "gst_percent": GST_RATE_PERCENT, "min_seats": MIN_SEATS,
        "negotiated": bool(org.licence_price_6m or org.licence_price_12m or org.licence_coins_per_seat),
    }


def quote(org: Organization, seats: int, months: int) -> dict:
    if months not in SEAT_PRICE:
        raise LicenceError(400, "Choose 6 or 12 months.")
    if not MIN_SEATS <= seats <= MAX_SEATS:
        raise LicenceError(400, f"Choose between {MIN_SEATS} and {MAX_SEATS:,} seats.")
    prices = prices_for(org)
    seat_price = prices["seat_price"][months]
    subtotal = seat_price * seats
    gst = round(subtotal * GST_RATE_PERCENT / 100)
    return {"seats": seats, "months": months, "seat_price": seat_price, "subtotal": subtotal, "gst": gst,
            "total": subtotal + gst, "coins_per_seat": prices["coins_per_seat"], "currency": "INR"}


# --- dates -------------------------------------------------------------------

def add_months(moment: datetime, months: int) -> datetime:
    """The same day `months` later (the month's last day when it is shorter)."""
    month_index = moment.month - 1 + months
    year, month = moment.year + month_index // 12, month_index % 12 + 1
    return moment.replace(year=year, month=month, day=min(moment.day, calendar.monthrange(year, month)[1]))


def period_of(moment: datetime) -> str:
    return moment.strftime("%Y-%m")


def _paid(session, org_id: str) -> list[OrgLicence]:
    return (session.query(OrgLicence).filter_by(organization_id=org_id, status=PAID)
            .order_by(OrgLicence.starts_at).all())


def current(session, org_id: str, now: datetime | None = None) -> tuple[OrgLicence | None, str]:
    """The licence that applies now and its state: active, in its grace
    period, expired (the last one ended), or none (never bought)."""
    now = now or datetime.utcnow()
    paid = _paid(session, org_id)
    if not paid:
        return None, NONE
    for licence in paid:
        if licence.starts_at <= now < licence.ends_at:
            return licence, ACTIVE
    ended = [lic for lic in paid if lic.ends_at <= now]
    upcoming = [lic for lic in paid if lic.starts_at > now]
    last = max(ended, key=lambda lic: lic.ends_at) if ended else None
    if last is not None and now < last.ends_at + timedelta(days=GRACE_DAYS):
        return last, GRACE
    if last is None and upcoming:
        return None, NONE   # bought, not started yet
    return last, EXPIRED


def students(session, org_id: str) -> int:
    return session.query(OrganizationMember).filter_by(organization_id=org_id, role="member").count()


def seats_left(session, org: Organization) -> int | None:
    """Free student seats under the licence that applies now (grace counts),
    None when no licence applies (no seat limit)."""
    licence, state = current(session, org.id)
    if licence is None or state not in (ACTIVE, GRACE):
        return None
    return licence.seats - students(session, org.id)


# --- views -------------------------------------------------------------------

def _licence_dict(licence: OrgLicence) -> dict:
    return {
        "id": licence.id, "seats": licence.seats, "months": licence.months, "coins_per_seat": licence.coins_per_seat,
        "seat_price": licence.seat_price, "subtotal": licence.subtotal, "gst": licence.gst, "total": licence.subtotal + licence.gst,
        "status": licence.status, "paid_online": bool(licence.payment_id), "payment_id": licence.payment_id,
        "reference": licence.reference,
        "starts_at": licence.starts_at.isoformat() if licence.starts_at else None,
        "ends_at": licence.ends_at.isoformat() if licence.ends_at else None,
        "created_at": licence.created_at.isoformat() if licence.created_at else None,
    }


def view(session, org: Organization) -> dict:
    """What the college dashboard and the platform admin show."""
    licence, state = current(session, org.id)
    paid = _paid(session, org.id)
    ends = max((lic.ends_at for lic in paid), default=None)
    return {
        "state": state,
        "current": _licence_dict(licence) if licence else None,
        "valid_until": ends.isoformat() if ends else None,
        "grace_until": (licence.ends_at + timedelta(days=GRACE_DAYS)).isoformat() if licence and state == GRACE else None,
        "students": students(session, org.id),
        "seats": licence.seats if licence and state in (ACTIVE, GRACE) else None,
        "prices": {**prices_for(org), "seat_price": {str(k): v for k, v in prices_for(org)["seat_price"].items()}},
        "history": [_licence_dict(lic) for lic in session.query(OrgLicence).filter_by(organization_id=org.id)
                    .order_by(OrgLicence.created_at.desc()).all() if lic.status == PAID],
    }


def for_college(user_id: str, org_id: str) -> dict:
    """The college's licence, for its owner, admins and staff."""
    from app.organizations.service import _require_admin

    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id)
        return view(session, session.get(Organization, org_id))
    finally:
        session.close()


def for_platform(org_id: str) -> dict:
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        if org is None or org.status == "deleted":
            raise LicenceError(404, "No such organization.")
        return view(session, org)
    finally:
        session.close()


def quote_for_college(user_id: str, org_id: str, seats: int, months: int) -> dict:
    from app.organizations.service import _require_admin

    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id, managers_only=True)
        return quote(session.get(Organization, org_id), seats, months)
    finally:
        session.close()


def order_for_college(user_id: str, org_id: str, seats: int, months: int, gstin: str | None) -> dict:
    """The owner or an admin pays for seats online (staff cannot buy)."""
    from app.organizations.service import _require_admin

    session = db.get_session()
    try:
        member = _require_admin(session, user_id, org_id, managers_only=True)
        user = session.get(User, member.user_id)
        if user is None:
            raise LicenceError(401, "Account not found.")
        return create_order(session, session.get(Organization, org_id), user, seats, months, gstin)
    finally:
        session.close()


# --- buying ------------------------------------------------------------------

def create_order(session, org: Organization, user: User, seats: int, months: int, gstin: str | None) -> dict:
    """A Razorpay order for a licence, paid in the in-app checkout. The
    licence waits as "pending" until Razorpay confirms the payment."""
    from app.billing.routes import _credentials   # billing imports nothing from here

    priced = quote(org, seats, months)
    key_id, key_secret = _credentials()
    notes = {"user_id": user.id, "plan_id": PLAN_ID, "organization_id": org.id, "seats": str(seats), "months": str(months),
             "email": user.email}
    if gstin:
        notes["gstin"] = gstin
    receipt = f"lic_{org.id[:10]}_{int(datetime.utcnow().timestamp())}"
    try:
        response = httpx.post("https://api.razorpay.com/v1/orders", auth=(key_id, key_secret), timeout=15,
                              json={"amount": priced["total"], "currency": "INR", "receipt": receipt, "notes": notes})
        response.raise_for_status()
        order = response.json()
    except httpx.HTTPError as exc:
        raise LicenceError(502, "Unable to create the payment order. Please try again.") from exc
    payment = Payment(user_id=user.id, plan_id=PLAN_ID, amount=priced["total"], currency="INR",
                      razorpay_order_id=order["id"], customer_gstin=gstin)
    session.add(payment)
    session.flush()
    session.add(OrgLicence(organization_id=org.id, seats=seats, months=months, coins_per_seat=priced["coins_per_seat"],
                           seat_price=priced["seat_price"], subtotal=priced["subtotal"], gst=priced["gst"],
                           status=PENDING, payment_id=payment.id, bought_by=user.id))
    session.commit()
    return {
        "key_id": key_id, "order_id": order["id"], "amount": priced["total"], "currency": "INR",
        "name": f"Seat licence: {seats} seats, {months} months",
        "prefill": {"name": user.name or "", "email": user.email, "contact": user.mobile or ""},
        "readonly": {"email": True},
    }


def _start(session, org_id: str, now: datetime) -> datetime:
    """A new licence starts now, or when the college's last one ends. Whole
    seconds: MySQL DATETIME rounds a fraction up, which would make a licence
    bought at 12:00:00.7 "not started" until 12:00:01 -- and skip the coins
    granted the moment it is switched on."""
    now = now.replace(microsecond=0)
    ends = [lic.ends_at for lic in _paid(session, org_id) if lic.ends_at and lic.ends_at > now]
    return max(ends) if ends else now


def activate_for_payment(payment_id: str) -> OrgLicence | None:
    """Switches on the licence a confirmed payment bought. Called only by the
    request that marked the payment paid (billing/routes.py:_mark_paid), so
    it runs once per payment."""
    session = db.get_session()
    try:
        licence = session.query(OrgLicence).filter_by(payment_id=payment_id).first()
        if licence is None or licence.status != PENDING:
            logger.warning("licence payment %s has no pending licence", payment_id)
            return None
        now = datetime.utcnow()
        licence.starts_at = _start(session, licence.organization_id, now)
        licence.ends_at = add_months(licence.starts_at, licence.months)
        licence.status = PAID
        session.commit()
        org_id = licence.organization_id
        session.expunge(licence)
    finally:
        session.close()
    grant_month(org_id)
    return licence


def record_offline(org_id: str, seats: int, months: int, reference: str, recorded_by: str,
                   seat_price: int | None = None, starts_at: datetime | None = None) -> dict:
    """Platform admin: a licence paid by bank transfer (or given), with its
    invoice or transfer reference."""
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        if org is None or org.status == "deleted":
            raise LicenceError(404, "No such organization.")
        # A recorded licence may be smaller than the online minimum (a pilot).
        if not 1 <= seats <= MAX_SEATS:
            raise LicenceError(400, "Enter the number of seats.")
        if months not in SEAT_PRICE:
            raise LicenceError(400, "Choose 6 or 12 months.")
        price = seat_price if seat_price is not None else prices_for(org)["seat_price"][months]
        subtotal = price * seats
        start = (starts_at.replace(microsecond=0) if starts_at else None) or _start(session, org_id, datetime.utcnow())
        licence = OrgLicence(organization_id=org_id, seats=seats, months=months, coins_per_seat=prices_for(org)["coins_per_seat"],
                             seat_price=price, subtotal=subtotal, gst=round(subtotal * GST_RATE_PERCENT / 100), status=PAID,
                             reference=" ".join(reference.split())[:120] or None, bought_by=recorded_by,
                             starts_at=start, ends_at=add_months(start, months))
        session.add(licence)
        session.commit()
        result = _licence_dict(licence)
    finally:
        session.close()
    grant_month(org_id)
    return result


def set_prices(org_id: str, price_6m: int | None, price_12m: int | None, coins_per_seat: int | None) -> dict:
    """Platform admin: a negotiated price for one college (0 or None: the list)."""
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        if org is None or org.status == "deleted":
            raise LicenceError(404, "No such organization.")
        org.licence_price_6m = price_6m or None
        org.licence_price_12m = price_12m or None
        org.licence_coins_per_seat = coins_per_seat or None
        session.commit()
        return view(session, org)
    finally:
        session.close()


def invoice_details(session, payment: Payment) -> tuple[str, tuple[int, int]] | None:
    """(description, (price before GST, GST)) for a licence payment's invoice."""
    licence = session.query(OrgLicence).filter_by(payment_id=payment.id).first()
    if licence is None:
        return None
    org = session.get(Organization, licence.organization_id)
    name = org.name if org else "College"
    return (f"SkillDARA seat licence for {name}: {licence.seats} seats x {licence.months} months",
            (licence.subtotal, licence.gst))


# --- college coins -------------------------------------------------------------

def grant_month(org_id: str, user_id: str | None = None, now: datetime | None = None) -> int:
    """Sets this month's college coins for the college's students (or one
    student) who have not had them this month, under the licence that is
    active now. Returns how many students got them. Never raises."""
    now = now or datetime.utcnow()
    period = period_of(now)
    session = db.get_session()
    granted = 0
    try:
        licence, state = current(session, org_id, now)
        if licence is None or state != ACTIVE:
            return 0
        tokens = int(licence.coins_per_seat * TOKENS_PER_COIN)
        query = session.query(OrganizationMember.user_id).filter_by(organization_id=org_id, role="member")
        if user_id is not None:
            query = query.filter_by(user_id=user_id)
        had = {row[0] for row in session.query(OrgCoinAllowance.user_id).filter_by(organization_id=org_id, period=period)}
        for (member_user_id,) in query.all():
            if member_user_id in had:
                continue
            try:
                # The unique (user, month) row first: two runs at once cannot both reset.
                session.add(OrgCoinAllowance(organization_id=org_id, user_id=member_user_id, period=period,
                                             licence_id=licence.id, tokens=tokens))
                session.flush()
                session.execute(text("UPDATE users SET org_token_balance = :tokens WHERE id = :user_id"),
                                {"tokens": tokens, "user_id": member_user_id})
                session.commit()
                granted += 1
            except IntegrityError:
                session.rollback()
        return granted
    except Exception:  # noqa: BLE001 - a failed grant must never stop a join or the cycle
        logger.warning("college coins not granted for organization %s", org_id, exc_info=True)
        session.rollback()
        return granted
    finally:
        session.close()


def clear(user_id: str) -> None:
    """The student left (or was taken out of) the college: its unused coins go."""
    session = db.get_session()
    try:
        session.execute(text("UPDATE users SET org_token_balance = 0 WHERE id = :user_id"), {"user_id": user_id})
        session.commit()
    finally:
        session.close()


def clear_organization(session, org_id: str) -> int:
    """Every student's college coins go (the licence ended); in the caller's session."""
    ids = [row[0] for row in session.query(OrganizationMember.user_id).filter_by(organization_id=org_id)]
    if not ids:
        return 0
    return session.query(User).filter(User.id.in_(ids)).update({"org_token_balance": 0}, synchronize_session=False)


# --- the regular run -------------------------------------------------------------

def _state_once(session, key: str) -> bool:
    """True the first time this key is seen (MonitorState as a once-only marker)."""
    if session.get(MonitorState, key) is not None:
        return False
    session.add(MonitorState(key=key, value=datetime.utcnow().isoformat()))
    return True


def run_due(now: datetime | None = None) -> dict:
    """Monthly coins, renewal reminders and the end of a licence, for every
    college that ever bought one. Safe to run as often as wanted."""
    now = now or datetime.utcnow()
    session = db.get_session()
    done = {"granted": 0, "reminders": 0, "ended": 0}
    try:
        org_ids = [row[0] for row in session.query(OrgLicence.organization_id).filter_by(status=PAID).distinct()]
    finally:
        session.close()
    for org_id in org_ids:
        done["granted"] += grant_month(org_id, now=now)
        session = db.get_session()
        try:
            org = session.get(Organization, org_id)
            if org is None or org.status == "deleted":
                continue
            paid = _paid(session, org_id)
            last = max(paid, key=lambda lic: lic.ends_at)
            days_left = (last.ends_at - now).total_seconds() / 86400
            due = [d for d in REMINDER_DAYS if 0 < days_left <= d]
            if due:
                smallest = min(due)
                # Marking every larger window too: a licence bought with 5 days
                # left gets one reminder, not three.
                fresh = [_state_once(session, f"licence_reminder:{last.id}:{d}") for d in REMINDER_DAYS if d >= smallest]
                session.commit()
                if fresh and fresh[-1]:
                    _email_owners(session, org, last, max(1, round(days_left)))
                    done["reminders"] += 1
            if now >= last.ends_at + timedelta(days=GRACE_DAYS) and _state_once(session, f"licence_ended:{last.id}"):
                clear_organization(session, org_id)
                session.commit()
                done["ended"] += 1
                logger.info("licence %s of organization %s ended; college coins cleared", last.id, org_id)
        except Exception:  # noqa: BLE001 - one college must not stop the others
            logger.warning("licence run failed for organization %s", org_id, exc_info=True)
            session.rollback()
        finally:
            session.close()
    return done


def _owner_emails(session, org_id: str) -> list[str]:
    rows = (session.query(User.email).join(OrganizationMember, OrganizationMember.user_id == User.id)
            .filter(OrganizationMember.organization_id == org_id, OrganizationMember.role.in_(("owner", "admin"))).all())
    return sorted({email for (email,) in rows if email})


def _email_owners(session, org: Organization, licence: OrgLicence, days_left: int) -> bool:
    from app.auth.email_verification import SMTP_TIMEOUT_SECONDS, _smtp_settings

    settings = _smtp_settings()
    recipients = _owner_emails(session, org.id)
    if settings is None or not recipients:
        logger.info("licence reminder for %s not emailed (no SMTP or no admins)", org.id)
        return False
    ends = licence.ends_at.strftime("%d %b %Y")
    message = EmailMessage()
    message["Subject"] = f"SkillDARA: {org.name}'s licence ends in {days_left} day{'s' if days_left != 1 else ''}"
    message["From"] = f"SkillDARA <{settings['sender']}>"
    message["To"] = ", ".join(recipients)
    body = (f"{org.name}'s SkillDARA seat licence ({licence.seats} seats) ends on {ends}.\n\n"
            f"Renew it from your college dashboard (Licence tab) to keep your students' monthly coins. "
            f"After the end there are {GRACE_DAYS} days of grace; then the college coins stop. "
            "Students keep their accounts and everything they have done.\n")
    message.set_content(body)
    message.add_alternative(f'<div style="font-family:Arial,sans-serif;max-width:560px;color:#1c2434">'
                            f'<h2 style="color:#2851d8">Your licence ends on {html.escape(ends)}</h2>'
                            f'<p style="white-space:pre-wrap">{html.escape(body)}</p></div>', subtype="html")
    context = ssl.create_default_context()
    try:
        if settings["port"] == 465:
            with smtplib.SMTP_SSL(settings["host"], settings["port"], timeout=SMTP_TIMEOUT_SECONDS, context=context) as smtp:
                smtp.login(settings["user"], settings["password"])
                smtp.send_message(message)
        else:
            with smtplib.SMTP(settings["host"], settings["port"], timeout=SMTP_TIMEOUT_SECONDS) as smtp:
                smtp.starttls(context=context)
                smtp.login(settings["user"], settings["password"])
                smtp.send_message(message)
        return True
    except (smtplib.SMTPException, OSError) as exc:
        logger.warning("licence reminder for %s not emailed: %s", org.id, type(exc).__name__)
        return False
