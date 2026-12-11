"""Platform admin API: every user, every payment, every agent, and the activity between them.

Read-only, and only for accounts with `users.is_admin` set (that flag is set by
ADMIN_EMAIL / ADMIN_PASSWORD at startup -- see auth/service.py:seed_admin_from_env --
never by anything a browser sends). Opening a user's conversation is written to the
log with the admin's id, because that is personal data.
"""
import logging
from collections import defaultdict
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, not_, or_

from app import admin_messages, config
from app.auth.security import get_current_user_id
from app.billing import openai_pool
from app.billing.plans import (
    PLANS, active_plan, charge_amount, credited_points, credited_tokens, payment_label, plan_name, points_for_tokens,
)
from app.db import get_session
from app.models import (
    AgentChatState, AgentRegistry, Conversation, ConversationMessage, OpenAICreditEntry, Payment, TokenUsageEvent, User,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/platform-admin", tags=["platform-admin"])

MAX_PAGE_SIZE = 100
_DAY = timedelta(days=1)


def require_admin(user_id: str = Depends(get_current_user_id)) -> str:
    session = get_session()
    try:
        user = session.get(User, user_id)
        if user is None or not user.is_admin:
            raise HTTPException(403, "Administrator access is required.")
        return user_id
    finally:
        session.close()


def _user_points(user: User) -> float:
    return points_for_tokens(max(0, user.token_balance or 0), user.tokens_per_point)


def _is_manual(payment: Payment) -> bool:
    """Recorded by hand: no Razorpay payment id, or a manual_... id/order."""
    payment_id = (payment.razorpay_payment_id or "").lower()
    return not payment_id or payment_id.startswith("manual") or (payment.razorpay_order_id or "").lower().startswith("manual")


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _rupees(paise) -> float:
    # int(): MySQL's SUM() returns a Decimal, which JSON would send as the string "599.00".
    return round(int(paise or 0) / 100, 2)


def _paid_by_user(session) -> dict[str, int]:
    rows = session.query(Payment.user_id, func.sum(Payment.amount)).filter(Payment.status == "paid").group_by(Payment.user_id).all()
    return {user_id: int(total or 0) for user_id, total in rows}


def _plans_by_user(session) -> dict[str, str]:
    """Each paying user's current billing plan name (Basic/Standard/...);
    users without an active plan are left out and shown as Free."""
    paid = defaultdict(list)
    for payment in session.query(Payment).filter(Payment.status == "paid").order_by(Payment.paid_at.desc()):
        paid[payment.user_id].append(payment)
    plans = {}
    for user_id, payments in paid.items():
        plan_id, _ = active_plan(payments)
        if plan_id != "free":
            plans[user_id] = plan_name(plan_id)
    return plans


def _chat_usage(session) -> list[dict]:
    """Chats, distinct users and messages per agent (the chat's agent id, e.g. "capstone-project")."""
    chats = defaultdict(lambda: {"chats": 0, "users": set(), "messages": 0, "last_active": None})
    for agent_id, user_id, updated in session.query(Conversation.agent_id, Conversation.user_id, Conversation.updated_at).filter(Conversation.deleted_at.is_(None)):
        entry = chats[agent_id]
        entry["chats"] += 1
        entry["users"].add(user_id)
        if updated and (entry["last_active"] is None or updated > entry["last_active"]):
            entry["last_active"] = updated
    message_counts = (
        session.query(Conversation.agent_id, func.count(ConversationMessage.id))
        .join(ConversationMessage, (ConversationMessage.conversation_id == Conversation.id) & (ConversationMessage.user_id == Conversation.user_id))
        .filter(Conversation.deleted_at.is_(None))
        .group_by(Conversation.agent_id)
        .all()
    )
    for agent_id, count in message_counts:
        chats[agent_id]["messages"] = int(count)
    return sorted(
        ({"agent_id": agent_id, "chats": e["chats"], "users": len(e["users"]), "messages": e["messages"], "last_active": _iso(e["last_active"])} for agent_id, e in chats.items()),
        key=lambda item: item["chats"], reverse=True,
    )


@router.get("/overview")
def overview(_admin: str = Depends(require_admin)) -> dict:
    now = datetime.utcnow()
    session = get_session()
    try:
        users_total = session.query(func.count(User.id)).scalar() or 0
        users = {
            "total": users_total,
            "new_7d": session.query(func.count(User.id)).filter(User.created_at >= now - 7 * _DAY).scalar() or 0,
            "new_30d": session.query(func.count(User.id)).filter(User.created_at >= now - 30 * _DAY).scalar() or 0,
            "admins": session.query(func.count(User.id)).filter(User.is_admin.is_(True)).scalar() or 0,
        }

        payments = session.query(Payment).all()
        paid = [p for p in payments if p.status == "paid"]
        by_status: dict[str, int] = defaultdict(int)
        for p in payments:
            by_status[p.status] += 1
        by_plan: dict[str, dict] = {}
        for p in paid:
            entry = by_plan.setdefault(p.plan_id, {"plan_id": p.plan_id, "label": payment_label(p.plan_id), "count": 0, "amount": 0})
            entry["count"] += 1
            entry["amount"] += p.amount
        daily: dict[str, dict] = {}
        for offset in range(29, -1, -1):
            day = (now - offset * _DAY).date().isoformat()
            daily[day] = {"date": day, "amount": 0, "count": 0}
        for p in paid:
            when = (p.paid_at or p.created_at)
            key = when.date().isoformat()
            if key in daily:
                daily[key]["amount"] += p.amount
                daily[key]["count"] += 1
        revenue = {
            "currency": "INR",
            "total": _rupees(sum(p.amount for p in paid)),
            "last_30d": _rupees(sum(p.amount for p in paid if (p.paid_at or p.created_at) >= now - 30 * _DAY)),
            "last_7d": _rupees(sum(p.amount for p in paid if (p.paid_at or p.created_at) >= now - 7 * _DAY)),
            "paid_count": len(paid),
            "paying_customers": len({p.user_id for p in paid}),
            "by_status": dict(by_status),
            "by_plan": sorted(({**e, "amount": _rupees(e["amount"])} for e in by_plan.values()), key=lambda e: e["amount"], reverse=True),
            "daily": [{**d, "amount": _rupees(d["amount"])} for d in daily.values()],
        }

        tokens = {
            "outstanding_balance": int(session.query(func.sum(User.token_balance)).scalar() or 0),
            "credited_by_payments": sum(credited_tokens(p) for p in paid),
            "users_out_of_tokens": session.query(func.count(User.id)).filter(User.token_balance <= 0).scalar() or 0,
            # What the admin screens show: each account's balance at its own rate.
            "outstanding_points": round(sum(
                points_for_tokens(max(0, balance or 0), rate)
                for balance, rate in session.query(User.token_balance, User.tokens_per_point)
            ), 2),
            "points_sold": round(sum(credited_points(p) for p in paid), 2),
        }

        usage = _chat_usage(session)
        week_ago = now - 7 * _DAY
        activity = {
            "conversations": session.query(func.count()).select_from(Conversation).filter(Conversation.deleted_at.is_(None)).scalar() or 0,
            "messages": session.query(func.count(ConversationMessage.id)).scalar() or 0,
            "active_users_7d": session.query(func.count(func.distinct(Conversation.user_id))).filter(Conversation.updated_at >= week_ago, Conversation.deleted_at.is_(None)).scalar() or 0,
            "by_agent": usage,
        }

        cutoff = now - timedelta(seconds=config.HEARTBEAT_TTL_SECONDS)
        registry = session.query(AgentRegistry).all()
        agents = {
            "registered": len({r.agent_name for r in registry}),
            "healthy": len({r.agent_name for r in registry if r.status == "healthy" and r.last_heartbeat >= cutoff}),
        }

        recent_users = session.query(User).order_by(User.created_at.desc()).limit(6).all()
        recent_payments = session.query(Payment).order_by(Payment.created_at.desc()).limit(6).all()
        emails = {u.id: u.email for u in session.query(User.id, User.email).filter(User.id.in_([p.user_id for p in recent_payments] or [""]))}
        return {
            "generated_at": now.isoformat(),
            "users": users, "revenue": revenue, "tokens": tokens, "activity": activity, "agents": agents,
            "recent_signups": [{"id": u.id, "name": u.name, "email": u.email, "created_at": _iso(u.created_at)} for u in recent_users],
            "recent_payments": [
                {"id": p.id, "email": emails.get(p.user_id, ""), "label": payment_label(p.plan_id), "amount": _rupees(p.amount), "status": p.status, "created_at": _iso(p.created_at)}
                for p in recent_payments
            ],
        }
    finally:
        session.close()


@router.get("/users")
def list_users(
    search: str = "", sort: str = Query("newest", pattern="^(newest|oldest|balance|spent|active)$"),
    page: int = Query(1, ge=1), limit: int = Query(25, ge=1, le=MAX_PAGE_SIZE), _admin: str = Depends(require_admin),
) -> dict:
    session = get_session()
    try:
        query = session.query(User)
        term = search.strip()
        if term:
            like = f"%{term.lower()}%"
            query = query.filter(or_(func.lower(User.name).like(like), func.lower(User.email).like(like), func.lower(User.mobile).like(like)))
        users = query.all()
        paid = _paid_by_user(session)
        plans = _plans_by_user(session)
        chat_rows = session.query(Conversation.user_id, func.count(), func.max(Conversation.updated_at), func.count(func.distinct(Conversation.agent_id))) \
            .filter(Conversation.deleted_at.is_(None)).group_by(Conversation.user_id).all()
        chats = {user_id: (int(count), last, int(agents)) for user_id, count, last, agents in chat_rows}
        rows = [{
            "id": u.id, "name": u.name, "email": u.email, "mobile": u.mobile or "", "is_admin": bool(u.is_admin), "google": bool(u.google_id),
            "created_at": _iso(u.created_at), "token_balance": u.token_balance, "points": _user_points(u), "paid_total": _rupees(paid.get(u.id, 0)),
            "plan_name": plans.get(u.id, "Free"),
            "chats": chats.get(u.id, (0, None, 0))[0], "agents_used": chats.get(u.id, (0, None, 0))[2],
            "last_active": _iso(chats.get(u.id, (0, None, 0))[1]),
        } for u in users]
        keys = {
            "newest": (lambda r: r["created_at"] or "", True), "oldest": (lambda r: r["created_at"] or "", False),
            "balance": (lambda r: (r["points"], r["token_balance"]), False), "spent": (lambda r: r["paid_total"], True),
            "active": (lambda r: r["last_active"] or "", True),
        }
        key, reverse = keys[sort]
        rows.sort(key=key, reverse=reverse)
        total = len(rows)
        start = (page - 1) * limit
        return {"total": total, "page": page, "limit": limit, "users": rows[start:start + limit]}
    finally:
        session.close()


@router.get("/users/{user_id}")
def user_detail(user_id: str, _admin: str = Depends(require_admin)) -> dict:
    session = get_session()
    try:
        user = session.get(User, user_id)
        if user is None:
            raise HTTPException(404, "User not found.")
        payments = session.query(Payment).filter_by(user_id=user_id).order_by(Payment.created_at.desc()).all()
        conversations = session.query(Conversation).filter_by(user_id=user_id).order_by(Conversation.updated_at.desc()).all()
        counts = dict(
            session.query(ConversationMessage.conversation_id, func.count(ConversationMessage.id)).filter_by(user_id=user_id).group_by(ConversationMessage.conversation_id).all()
        )
        states = session.query(AgentChatState).filter_by(user_id=user_id).order_by(AgentChatState.updated_at.desc()).all()
        # Every charge against the balance, newest first: where the coins went,
        # even for use that leaves no chat (Boss, voice, the career plan, tests).
        usage = session.query(TokenUsageEvent).filter_by(user_id=user_id).order_by(TokenUsageEvent.created_at.desc()).all()
        by_agent: dict[str, dict] = {}
        for event in usage:
            row = by_agent.setdefault(event.agent_name or "", {"agent_name": event.agent_name or "", "uses": 0, "tokens": 0})
            row["uses"] += 1
            row["tokens"] += int(event.tokens or 0)
        paid = [p for p in payments if p.status == "paid"]
        current_plan, plan_expires = active_plan(sorted(paid, key=lambda p: p.paid_at or p.created_at, reverse=True))
        return {
            "user": {
                "id": user.id, "name": user.name, "email": user.email, "mobile": user.mobile or "", "is_admin": bool(user.is_admin),
                "google": bool(user.google_id), "created_at": _iso(user.created_at), "token_balance": user.token_balance, "points": _user_points(user),
                "consent_accepted_at": _iso(user.consent_accepted_at), "consent_policy_version": user.consent_policy_version,
                "plan": current_plan, "plan_name": plan_name(current_plan), "plan_expires_at": _iso(plan_expires),
            },
            "plans": [{"id": key, "name": plan["name"], "points": plan["points"]} for key, plan in PLANS.items()],
            "totals": {
                "paid": _rupees(sum(p.amount for p in paid)), "payments": len(payments), "paid_payments": len(paid),
                "tokens_bought": sum(credited_tokens(p) for p in paid),
                "points_bought": round(sum(credited_points(p) for p in paid), 2),
                "conversations": len([c for c in conversations if c.deleted_at is None]),
                "messages": sum(counts.values()),
            },
            "payments": [{
                "id": p.id, "label": payment_label(p.plan_id), "plan_id": p.plan_id, "amount": _rupees(p.amount), "currency": p.currency,
                "status": p.status, "razorpay_order_id": p.razorpay_order_id, "razorpay_payment_id": p.razorpay_payment_id,
                "created_at": _iso(p.created_at), "paid_at": _iso(p.paid_at), "tokens": credited_tokens(p),
                "points": credited_points(p),
            } for p in payments],
            "conversations": [{
                "id": c.id, "agent_id": c.agent_id, "title": c.title, "messages": counts.get(c.id, 0), "pinned": bool(c.pinned),
                "created_at": _iso(c.created_at), "updated_at": _iso(c.updated_at), "deleted": c.deleted_at is not None,
            } for c in conversations],
            "agent_progress": [{
                "agent_id": s.agent_id, "chat_id": s.chat_id, "step": (s.state or {}).get("step") if isinstance(s.state, dict) else None,
                "updated_at": _iso(s.updated_at),
            } for s in states],
            "usage": [{
                "agent_name": e.agent_name, "action": e.action, "tokens": int(e.tokens or 0),
                "points": round(points_for_tokens(e.tokens or 0, user.tokens_per_point), 2), "created_at": _iso(e.created_at),
            } for e in usage],
            "usage_by_agent": sorted(({**row, "points": round(points_for_tokens(row["tokens"], user.tokens_per_point), 2)}
                                      for row in by_agent.values()), key=lambda row: -row["tokens"]),
        }
    finally:
        session.close()


class AdminDeleteUserIn(BaseModel):
    # The account's email, typed again by the admin: a confirmation that the
    # right account is being erased (a mis-click cannot delete anyone).
    confirm_email: str = Field(min_length=3, max_length=255)


@router.delete("/users/{user_id}", status_code=204)
def delete_user_account(user_id: str, req: AdminDeleteUserIn, admin_id: str = Depends(require_admin)) -> Response:
    """Platform admin: erase an account exactly as its owner's own "delete my
    account" does (DPDP right to erasure): every agent's data, job data,
    chats, saved progress and the account. Payment rows stay (tax and
    accounting law), as for a self-deletion. Not for the admin's own account,
    another platform admin, or a college's only owner."""
    from app import agent_data, job_data
    from app.auth import service as auth_service
    from app.models import OrganizationMember

    session = get_session()
    try:
        user = session.get(User, user_id)
        if user is None:
            raise HTTPException(404, "User not found.")
        if user_id == admin_id:
            raise HTTPException(400, "You cannot delete your own account here.")
        if user.is_admin:
            raise HTTPException(400, "Platform admin accounts cannot be deleted here.")
        if (req.confirm_email or "").strip().lower() != (user.email or "").strip().lower():
            raise HTTPException(400, "The email typed does not match this account, so nothing was deleted.")
        member = session.query(OrganizationMember).filter_by(user_id=user_id).first()
        if member is not None and member.role == "owner":
            owners = session.query(OrganizationMember).filter_by(organization_id=member.organization_id, role="owner").count()
            if owners <= 1:
                raise HTTPException(409, "This user is the only owner of their organization. Make someone else an owner first.")
        email = user.email
    finally:
        session.close()
    try:
        agent_data.delete_user_data(user_id, email)
        job_data.delete_user_data(user_id)
    except (job_data.JobDataUnavailable, agent_data.AgentDataUnavailable) as exc:
        raise HTTPException(503, f"{exc} The account was not deleted; try again in a minute.") from exc
    auth_service.delete_user(user_id)
    logger.warning("platform admin %s deleted user account %s", admin_id, user_id)
    return Response(status_code=204)


class AdminGrantCoinsIn(BaseModel):
    coins: int = Field(ge=1, le=100_000)


@router.post("/users/{user_id}/coins")
def grant_user_coins(user_id: str, req: AdminGrantCoinsIn, admin_id: str = Depends(require_admin)) -> dict:
    """Platform admin: give one user coins for free. Recorded as a paid,
    zero-rupee payment (plan "admin_coins", order id manual_admin_...), so it
    shows as a manual grant in the admin's payments and in the learner's
    billing history. A coin is worth the same fixed tokens as an
    organization's coins."""
    import uuid

    from app.auth.service import add_credit
    from app.organizations.coins import TOKENS_PER_COIN

    session = get_session()
    try:
        user = session.get(User, user_id, with_for_update=True)
        if user is None:
            raise HTTPException(404, "User not found.")
        tokens = int(req.coins * TOKENS_PER_COIN)
        session.add(Payment(user_id=user_id, plan_id="admin_coins", amount=0, currency="INR",
                            razorpay_order_id=f"manual_admin_{uuid.uuid4().hex}", razorpay_payment_id=None,
                            status="paid", paid_at=datetime.utcnow(), credited_tokens=tokens, credited_points=float(req.coins)))
        add_credit(user, tokens, req.coins)
        session.commit()
        logger.warning("platform admin %s gave %d coins to user %s", admin_id, req.coins, user_id)
        return {"coins": req.coins, "points": _user_points(user)}
    finally:
        session.close()


class AdminSetPlanIn(BaseModel):
    plan: str = Field(min_length=1, max_length=32)       # a key of PLANS, or "free"
    give_coins: bool = True                               # also credit the plan's coins


@router.put("/users/{user_id}/plan")
def set_user_plan(user_id: str, req: AdminSetPlanIn, admin_id: str = Depends(require_admin)) -> dict:
    """Platform admin: put one user on a plan for free (a paid Rs 0 payment of
    that plan, with its coins unless give_coins is off), or back on Free (an
    "admin_free" row that ends the current plan). Nothing is deleted: the
    newest paid row decides the plan, as for a real purchase."""
    import uuid

    from app.auth.service import add_credit
    from app.billing.plans import ADMIN_FREE_PLAN

    if req.plan != "free" and req.plan not in PLANS:
        raise HTTPException(400, "Unknown plan.")
    session = get_session()
    try:
        user = session.get(User, user_id, with_for_update=True)
        if user is None:
            raise HTTPException(404, "User not found.")
        plan = PLANS.get(req.plan)
        give = plan is not None and req.give_coins
        tokens = int(plan["tokens"]) if give else 0
        points = float(plan["points"]) if give else 0.0
        session.add(Payment(user_id=user_id, plan_id=req.plan if plan else ADMIN_FREE_PLAN, amount=0, currency="INR",
                            razorpay_order_id=f"manual_admin_{uuid.uuid4().hex}", razorpay_payment_id=None,
                            status="paid", paid_at=datetime.utcnow(), credited_tokens=tokens, credited_points=points))
        if give:
            add_credit(user, tokens, points)
        session.commit()
        logger.warning("platform admin %s set user %s to plan %s (coins %s)", admin_id, user_id, req.plan, points)
        return {"plan": req.plan, "plan_name": plan_name(req.plan) if plan else "Free", "coins": points}
    finally:
        session.close()


@router.get("/users/{user_id}/conversations/{conversation_id}")
def conversation_messages(user_id: str, conversation_id: str, admin_id: str = Depends(require_admin)) -> dict:
    session = get_session()
    try:
        conversation = session.get(Conversation, (conversation_id, user_id))
        if conversation is None:
            raise HTTPException(404, "Conversation not found.")
        messages = session.query(ConversationMessage).filter_by(conversation_id=conversation_id, user_id=user_id).order_by(ConversationMessage.position).all()
        # Personal data: leave a trail of who looked at whose conversation.
        logger.info("admin %s viewed conversation %s of user %s (%d messages)", admin_id, conversation_id, user_id, len(messages))
        return {
            "id": conversation.id, "agent_id": conversation.agent_id, "title": conversation.title,
            "messages": [{"role": m.role, "content": m.content, "time": m.display_time, "created_at": _iso(m.created_at)} for m in messages],
        }
    finally:
        session.close()


def _manual_clause():
    """SQL for _is_manual on a paid row: no Razorpay payment id, or one marked
    manual_... (coins granted by an admin: manual_grant / manual_<n> /
    manual_org_...), so the admin sees the two kinds of money apart."""
    return and_(Payment.status == "paid", or_(
        func.coalesce(Payment.razorpay_payment_id, "") == "",
        func.lower(Payment.razorpay_payment_id).like("manual%"),
        func.lower(func.coalesce(Payment.razorpay_order_id, "")).like("manual%"),
    ))


def _plan_value(payment: Payment) -> int:
    """Paise a payment is worth: what was recorded, or -- for a plan given by
    hand and recorded at 0 -- what that plan costs (price + GST). Coins from an
    organization have no plan, so they stay 0."""
    if payment.amount:
        return int(payment.amount)
    plan = PLANS.get(payment.plan_id or "")
    return int(charge_amount(plan)) if plan else 0


def _payments_query(session, status: str, search: str, method: str):
    query = session.query(Payment, User.email, User.name).outerjoin(User, User.id == Payment.user_id)
    if status.strip():
        query = query.filter(Payment.status == status.strip())
    if method == "manual":
        query = query.filter(_manual_clause())
    elif method == "razorpay":
        query = query.filter(not_(_manual_clause()))
    term = search.strip().lower()
    if term:
        like = f"%{term}%"
        query = query.filter(or_(func.lower(User.email).like(like), func.lower(User.name).like(like), func.lower(Payment.razorpay_order_id).like(like),
                                 func.lower(func.coalesce(Payment.razorpay_payment_id, "")).like(like)))
    return query


@router.get("/payments")
def list_payments(
    status: str = "", search: str = "", page: int = Query(1, ge=1), limit: int = Query(25, ge=1, le=MAX_PAGE_SIZE),
    method: str = Query("", pattern="^(|manual|razorpay)$"),
    _admin: str = Depends(require_admin),
) -> dict:
    session = get_session()
    try:
        query = _payments_query(session, status, search, method)
        total = query.count()
        rows = query.order_by(Payment.created_at.desc()).offset((page - 1) * limit).limit(limit).all()
        summary_rows = session.query(Payment.status, func.count(), func.sum(Payment.amount)).group_by(Payment.status).all()
        paid_by_method = {"razorpay": {"count": 0, "amount": 0.0}, "manual": {"count": 0, "amount": 0.0}}
        manual_value = 0
        for payment in session.query(Payment).filter(Payment.status == "paid").all():
            kind = "manual" if _is_manual(payment) else "razorpay"
            paid_by_method[kind]["count"] += 1
            paid_by_method[kind]["amount"] += int(payment.amount or 0)
            if kind == "manual":
                manual_value += _plan_value(payment)
        for kind in paid_by_method.values():
            kind["amount"] = _rupees(kind["amount"])
        # What the manual rows are worth at plan prices (most are recorded at 0).
        paid_by_method["manual"]["value"] = _rupees(manual_value)
        return {
            "total": total, "page": page, "limit": limit,
            "summary": {s: {"count": int(c), "amount": _rupees(a)} for s, c, a in summary_rows},
            "paid_by_method": paid_by_method,
            "payments": [{
                "id": p.id, "user_id": p.user_id, "email": email or "(deleted account)", "name": name or "", "label": payment_label(p.plan_id),
                "amount": _rupees(p.amount), "currency": p.currency, "status": p.status, "razorpay_order_id": p.razorpay_order_id,
                "razorpay_payment_id": p.razorpay_payment_id, "created_at": _iso(p.created_at), "paid_at": _iso(p.paid_at),
                "method": "manual" if p.status == "paid" and _is_manual(p) else "razorpay",
                "value": _rupees(_plan_value(p)),
                "tokens": credited_tokens(p),
                "points": credited_points(p),
            } for p, email, name in rows],
        }
    finally:
        session.close()



@router.get("/payments/export")
def export_payments(
    status: str = "", search: str = "", method: str = Query("", pattern="^(|manual|razorpay)$"),
    _admin: str = Depends(require_admin),
) -> Response:
    """Every payment matching the same filters as the list, as a CSV file."""
    import csv
    import io

    session = get_session()
    try:
        rows = _payments_query(session, status, search, method).order_by(Payment.created_at.desc()).all()
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["Email", "Name", "For", "Type", "Status", "Amount (INR)", "Plan value (INR)", "Coins",
                         "Created (UTC)", "Paid (UTC)", "Razorpay payment id", "Order id"])
        for p, email, name in rows:
            kind = "Manual" if p.status == "paid" and _is_manual(p) else "Razorpay"
            writer.writerow([email or "(deleted account)", name or "", payment_label(p.plan_id), kind, p.status,
                             f"{_rupees(p.amount):.2f}", f"{_rupees(_plan_value(p)):.2f}", round(credited_points(p) or 0, 2),
                             _iso(p.created_at) or "", _iso(p.paid_at) or "", p.razorpay_payment_id or "", p.razorpay_order_id or ""])
    finally:
        session.close()
    name = f"skilldara-payments-{method or 'all'}-{datetime.utcnow():%Y-%m-%d}.csv"
    # A BOM so Excel reads the rupee names and UTF-8 text correctly.
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})

@router.get("/boss-reports")
def boss_reports(_admin: str = Depends(require_admin)) -> dict:
    """Problems learners asked Boss to report, newest first (every one), with
    how often each kind came up in the last 30 days, so repeated problems
    stand out, and how many each learner and each agent has had in all."""
    from app.models import BossIssueReport

    session = get_session()
    try:
        since = datetime.utcnow() - timedelta(days=30)
        counts = (session.query(BossIssueReport.category, func.count(), func.count(func.distinct(BossIssueReport.user_id)))
                  .filter(BossIssueReport.created_at >= since).group_by(BossIssueReport.category).all())
        rows = (session.query(BossIssueReport, User.name, User.email).join(User, User.id == BossIssueReport.user_id)
                .order_by(BossIssueReport.created_at.desc()).all())
        replies = admin_messages.by_report([r.id for r, _name, _email in rows])
        by_user: dict[str, dict] = {}
        by_agent: dict[str, dict] = {}
        for r, name, email in rows:
            is_open = (r.status or "open") == "open"
            person = by_user.setdefault(r.user_id, {"user_id": r.user_id, "name": name, "email": email, "reports": 0, "open": 0,
                                                    "agents": set(), "last_at": r.created_at})
            agent = by_agent.setdefault(r.agent_id or "", {"agent_id": r.agent_id or "", "reports": 0, "open": 0, "learners": set()})
            for bucket in (person, agent):
                bucket["reports"] += 1
                bucket["open"] += is_open
            person["agents"].add(r.agent_id or "")
            agent["learners"].add(r.user_id)
        return {
            "repeated": sorted(({"category": category, "reports": reports, "learners": learners}
                                for category, reports, learners in counts), key=lambda item: -item["reports"]),
            "reports": [{"id": r.id, "user_id": r.user_id, "category": r.category, "agent_id": r.agent_id, "message": r.message,
                         "name": name, "email": email, "created_at": _iso(r.created_at),
                         "status": r.status or "open", "solved_at": _iso(r.solved_at),
                         "replies": replies.get(r.id, [])} for r, name, email in rows],
            "by_user": sorted(({**{k: v for k, v in p.items() if k not in ("agents", "last_at")},
                                "agents": sorted(a for a in p["agents"] if a), "last_at": _iso(p["last_at"])}
                               for p in by_user.values()), key=lambda item: (-item["reports"], item["email"] or "")),
            "by_agent": sorted(({**{k: v for k, v in a.items() if k != "learners"}, "learners": len(a["learners"])}
                                for a in by_agent.values()), key=lambda item: (-item["reports"], item["agent_id"])),
        }
    finally:
        session.close()


class ReportStatusIn(BaseModel):
    solved: bool
    # The note sent to the learner when it is solved; empty sends the standard one.
    message: str = Field(default="", max_length=2000)


class ReportMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


def _messages_call(fn, *args):
    try:
        return fn(*args)
    except admin_messages.MessageError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc


@router.put("/boss-reports/{report_id}/status")
def set_boss_report_status(report_id: str, req: ReportStatusIn, admin_id: str = Depends(require_admin)) -> dict:
    """Mark a report solved (the learner gets a message, shown next time they
    open the app) or open it again."""
    return _messages_call(admin_messages.set_report_status, admin_id, report_id, req.solved, req.message)


@router.post("/boss-reports/{report_id}/messages", status_code=201)
def message_boss_reporter(report_id: str, req: ReportMessageIn, admin_id: str = Depends(require_admin)) -> dict:
    """A message from the team to the learner who sent this report."""
    return _messages_call(admin_messages.reply_to_report, admin_id, report_id, req.message)


@router.get("/enterprise-enquiries")
def enterprise_enquiries(limit: int = Query(100, ge=1, le=500), _admin: str = Depends(require_admin)) -> dict:
    """Enterprise plan enquiries from the billing page, newest first."""
    from app.models import EnterpriseEnquiry

    session = get_session()
    try:
        rows = session.query(EnterpriseEnquiry).order_by(EnterpriseEnquiry.created_at.desc()).limit(limit).all()
        total = session.query(EnterpriseEnquiry).count()
        return {"total": total, "enquiries": [{
            "id": r.id, "organization": r.organization, "organization_type": r.organization_type,
            "contact_name": r.contact_name, "email": r.email, "phone": r.phone, "learners": r.learners,
            "city": r.city, "message": r.message, "emailed": bool(r.emailed), "created_at": _iso(r.created_at),
        } for r in rows]}
    finally:
        session.close()


@router.get("/agents")
def list_agents(_admin: str = Depends(require_admin)) -> dict:
    now = datetime.utcnow()
    session = get_session()
    try:
        rows = session.query(AgentRegistry).order_by(AgentRegistry.agent_name, AgentRegistry.version.desc()).all()
        cutoff = now - timedelta(seconds=config.HEARTBEAT_TTL_SECONDS)
        agents = []
        for r in rows:
            schema = r.input_schema if isinstance(r.input_schema, dict) else {}
            actions = ((schema.get("properties") or {}).get("action") or {}).get("enum") or []
            age = int((now - r.last_heartbeat).total_seconds()) if r.last_heartbeat else None
            agents.append({
                "agent_name": r.agent_name, "version": r.version, "endpoint": r.endpoint, "description": r.description, "owner": r.owner or "",
                "plan_tier": r.plan_tier, "status": r.status, "last_heartbeat": _iso(r.last_heartbeat), "heartbeat_age_seconds": age,
                "online": r.status == "healthy" and bool(r.last_heartbeat and r.last_heartbeat >= cutoff), "actions": list(actions),
            })
        return {"agents": agents, "chat_usage": _chat_usage(session)}
    finally:
        session.close()


# --- OpenAI credit against users' tokens (billing/openai_pool.py) ----------

class OpenAIBalanceIn(BaseModel):
    balance_usd: float = Field(ge=0, le=1_000_000)
    note: str = Field("", max_length=255)


def _pool_view(session, figures: dict) -> dict:
    entries = session.query(OpenAICreditEntry).order_by(OpenAICreditEntry.created_at.desc()).limit(50).all()
    month_start = datetime.utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return {
        **figures, **openai_pool.alert_state(session), "generated_at": datetime.utcnow().isoformat(),
        # Charged since the 1st of this month (UTC), per college. Charges made
        # before colleges were recorded on them count as "on their own".
        "by_organization": openai_pool.spend_by_organization(session, month_start),
        "entries": [{"id": e.id, "balance_usd": round(e.balance_usd, 2), "note": e.note, "created_at": _iso(e.created_at)} for e in entries],
    }


@router.get("/openai-tokens")
def openai_tokens(_admin: str = Depends(require_admin)) -> dict:
    session = get_session()
    try:
        return _pool_view(session, openai_pool.summary(session))
    finally:
        session.close()


class OpenAIAdminKeyIn(BaseModel):
    key: str = Field(min_length=20, max_length=512)


@router.get("/openai-tokens/admin-key")
def openai_admin_key_status(_admin: str = Depends(require_admin)) -> dict:
    """Whether OpenAI's admin key is set; only a hint like 'sk-admin-…abcd', never the key."""
    return openai_pool.admin_key_status()


@router.put("/openai-tokens/admin-key")
def save_openai_admin_key(req: OpenAIAdminKeyIn, admin_id: str = Depends(require_admin)) -> dict:
    from app import secret_store

    key = req.key.strip()
    if not key.startswith("sk-admin-"):
        raise HTTPException(status_code=400, detail="That is not an OpenAI admin key. Admin keys start with sk-admin- "
                            "(platform.openai.com > Organization > Admin keys); a normal API key cannot read costs.")
    check = openai_pool.check_admin_key(key)
    if check == "rejected":
        raise HTTPException(status_code=400, detail="OpenAI refused this key. Check that it is an active admin key with read access.")
    if check == "unavailable":
        raise HTTPException(status_code=502, detail="OpenAI did not answer, so the key could not be checked. Try again in a minute.")
    secret_store.put(openai_pool.ADMIN_KEY_SECRET, key, updated_by=admin_id)
    openai_pool.clear_caches()
    logger.info("admin %s saved the OpenAI admin key", admin_id)
    return openai_pool.admin_key_status()


@router.delete("/openai-tokens/admin-key")
def remove_openai_admin_key(admin_id: str = Depends(require_admin)) -> dict:
    from app import secret_store

    secret_store.delete(openai_pool.ADMIN_KEY_SECRET)
    openai_pool.clear_caches()
    logger.info("admin %s removed the OpenAI admin key saved on the admin page", admin_id)
    return openai_pool.admin_key_status()


@router.get("/openai-tokens/live")
def openai_tokens_live(refresh: bool = False, _admin: str = Depends(require_admin)) -> dict:
    """Spending and tokens as the OpenAI platform reports them (needs OPENAI_ADMIN_KEY)."""
    return openai_pool.live_from_openai(refresh=refresh)


@router.post("/openai-tokens/balance", status_code=201)
def set_openai_balance(req: OpenAIBalanceIn, admin_id: str = Depends(require_admin)) -> dict:
    session = get_session()
    try:
        session.add(OpenAICreditEntry(balance_usd=req.balance_usd, note=" ".join(req.note.split()), entered_by=admin_id))
        session.commit()
    finally:
        session.close()
    logger.info("admin %s entered an OpenAI balance of $%.2f", admin_id, req.balance_usd)
    # Tell support at once if the new figure does not cover users' tokens.
    figures = openai_pool.check_and_alert()
    session = get_session()
    try:
        return _pool_view(session, figures)
    finally:
        session.close()


@router.get("/openai-tokens/users")
def openai_tokens_by_user(
    search: str = "", only_short: bool = False,
    page: int = Query(1, ge=1), limit: int = Query(25, ge=1, le=MAX_PAGE_SIZE), _admin: str = Depends(require_admin),
) -> dict:
    """Each user's tokens and whether OpenAI's credit covers them. Credit is
    counted out to users in the order they joined, so existing users are
    covered before new ones."""
    session = get_session()
    try:
        available = openai_pool.summary(session)["available_tokens"]
        used = dict(session.query(TokenUsageEvent.user_id, func.sum(TokenUsageEvent.tokens)).group_by(TokenUsageEvent.user_id).all())
        rows, running = [], 0
        for u in session.query(User).order_by(User.created_at.asc(), User.id.asc()):
            holding = max(0, u.token_balance or 0)
            running += holding
            rows.append({
                "id": u.id, "name": u.name, "email": u.email, "created_at": _iso(u.created_at),
                "token_balance": u.token_balance or 0, "used_tokens": int(used.get(u.id) or 0),
                "covered": None if available is None else (holding == 0 or running <= available),
            })
        term = search.strip().lower()
        if term:
            rows = [r for r in rows if term in (r["name"] or "").lower() or term in (r["email"] or "").lower()]
        if only_short:
            rows = [r for r in rows if r["covered"] is False]
        rows.reverse()   # newest first, as on the Users page
        start = (page - 1) * limit
        return {"total": len(rows), "page": page, "limit": limit, "users": rows[start:start + limit]}
    finally:
        session.close()
