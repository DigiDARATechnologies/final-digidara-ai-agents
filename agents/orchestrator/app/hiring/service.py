"""Hiring partners: the collaboration request, its review, partner logins and
the talent pool partners browse. See hiring/models.py for the flow.

The talent pool is every learner whose job readiness (their latest score for
their current target role, as the leaderboards use) is at least
MIN_READINESS. Platform admins, organization staff and learners who opted out
are never in it. Partners see a learner's profile and scores, never their
email or phone: an interview request goes to SkillDARA's team, who arrange it.
"""
from __future__ import annotations

import html
import logging
import os
import re
import secrets
import smtplib
import ssl
from collections import Counter
from datetime import datetime
from email.message import EmailMessage

from app import db
from app.auth.email_verification import SMTP_TIMEOUT_SECONDS, _smtp_settings
from app.auth.security import hash_password, verify_password
from app.hiring.models import (
    HiringInterest, HiringOptOut, HiringPartner, HiringPartnerRequest, HiringShortlist,
)
from app.models import LearnerProfile, Organization, OrganizationMember, User

logger = logging.getLogger("orchestrator.hiring")

MIN_READINESS = float(os.environ.get("HIRING_MIN_READINESS", "75"))
TEAM_EMAIL = (os.environ.get("HIRING_TEAM_EMAIL", "").strip()
              or os.environ.get("ENTERPRISE_ENQUIRY_EMAIL", "").strip() or "support@digidaratechnologies.com")
PORTAL_URL = os.environ.get("HIRING_PORTAL_URL", "").strip() or "https://skilldara.com/hire"

COMPANY_SIZES = ("1-10", "11-50", "51-200", "201-1000", "1001-5000", "5000+")
EMPLOYMENT_TYPES = {"full_time": "Full-time", "internship": "Internship", "contract": "Contract", "part_time": "Part-time"}
STAFF_ROLES = ("owner", "admin", "staff")
SORTS = ("score", "recent", "name")
MIN_PASSWORD = 8
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# No 0/O, 1/l/I: the team may read the password out over the phone.
_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"


class HiringError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _clean(value: object, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _str_list(value: object, limit: int, size: int) -> list[str]:
    if not isinstance(value, list):
        return []
    seen, result = set(), []
    for item in value:
        text = _clean(item, size)
        if text and text.lower() not in seen:
            seen.add(text.lower())
            result.append(text)
        if len(result) == limit:
            break
    return result


# ── Collaboration requests ───────────────────────────────────────────────────

def submit_request(data: dict) -> dict:
    """A company's collaboration request: saved, then emailed to the team (and
    a receipt to the company). A failed email loses nothing: the team also
    sees every request in the admin panel."""
    openings = data.get("openings")
    request = HiringPartnerRequest(
        company_name=_clean(data.get("company_name"), 200),
        website=_clean(data.get("website"), 255),
        industry=_clean(data.get("industry"), 120),
        company_size=data.get("company_size") if data.get("company_size") in COMPANY_SIZES else "",
        city=_clean(data.get("city"), 120),
        contact_name=_clean(data.get("contact_name"), 200),
        designation=_clean(data.get("designation"), 120),
        email=_clean(data.get("email"), 255).lower(),
        phone=re.sub(r"[^\d+ -]", "", str(data.get("phone") or ""))[:32].strip(),
        roles=str(data.get("roles") or "").strip()[:1000],
        openings=openings if isinstance(openings, int) and not isinstance(openings, bool) and 0 < openings <= 100_000 else None,
        skills=_str_list(data.get("skills"), 20, 60),
        employment_types=[t for t in _str_list(data.get("employment_types"), 4, 20) if t in EMPLOYMENT_TYPES],
        locations=_clean(data.get("locations"), 255),
        message=str(data.get("message") or "").strip()[:2000],
    )
    if len(request.company_name) < 2:
        raise HiringError(400, "Enter your company's name.")
    if len(request.contact_name) < 2:
        raise HiringError(400, "Enter the contact person's name.")
    if not _EMAIL.match(request.email):
        raise HiringError(400, "Enter a valid work email address.")
    if len(re.sub(r"\D", "", request.phone)) < 8:
        raise HiringError(400, "Enter a valid phone number.")
    if len(request.roles) < 2:
        raise HiringError(400, "Tell us which roles you are hiring for.")
    if data.get("agree") is not True:
        raise HiringError(400, "Please accept the partner terms to continue.")

    session = db.get_session()
    try:
        session.add(request)
        session.commit()
        request_id = request.id
        if _send(_team_request_email(request)):
            request.emailed = True
            session.commit()
        _send(_receipt_email(request))
    finally:
        session.close()
    return {"id": request_id, "status": "pending"}


def _request_dict(row: HiringPartnerRequest) -> dict:
    return {
        "id": row.id, "company_name": row.company_name, "website": row.website, "industry": row.industry,
        "company_size": row.company_size, "city": row.city, "contact_name": row.contact_name,
        "designation": row.designation, "email": row.email, "phone": row.phone, "roles": row.roles,
        "openings": row.openings, "skills": row.skills or [], "employment_types": row.employment_types or [],
        "locations": row.locations, "message": row.message, "status": row.status, "emailed": bool(row.emailed),
        "admin_note": row.admin_note, "reviewed_at": _iso(row.reviewed_at), "partner_id": row.partner_id,
        "created_at": _iso(row.created_at),
    }


def list_requests(status: str | None = None) -> dict:
    session = db.get_session()
    try:
        query = session.query(HiringPartnerRequest)
        if status in ("pending", "approved", "rejected"):
            query = query.filter(HiringPartnerRequest.status == status)
        rows = query.order_by(HiringPartnerRequest.created_at.desc()).limit(500).all()
        counts = Counter(s for (s,) in session.query(HiringPartnerRequest.status).all())
        return {"requests": [_request_dict(r) for r in rows],
                "counts": {key: counts.get(key, 0) for key in ("pending", "approved", "rejected")}}
    finally:
        session.close()


def _username_base(company: str) -> str:
    slug = re.sub(r"[^a-z0-9]", "", company.lower())[:18]
    return slug if len(slug) >= 3 else "partner"


def _new_password() -> str:
    while True:
        password = "".join(secrets.choice(_PASSWORD_ALPHABET) for _ in range(12))
        if any(c.isupper() for c in password) and any(c.islower() for c in password) and any(c.isdigit() for c in password):
            return password


def _clean_username(value: str) -> str:
    username = value.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,40}", username):
        raise HiringError(400, "A username is 3-41 letters, numbers, dots, dashes or underscores.")
    return username


def approve(request_id: str, admin_id: str, username: str = "") -> dict:
    """Creates the company's login. The password is returned this once (and
    emailed to the company), so the team can hand it over; only its hash is kept."""
    session = db.get_session()
    try:
        request = session.get(HiringPartnerRequest, request_id)
        if request is None:
            raise HiringError(404, "This request no longer exists.")
        if request.status == "approved":
            raise HiringError(409, "This request is already approved. Reset the partner's password to send a new one.")
        if username:
            username = _clean_username(username)
            if session.query(HiringPartner).filter_by(username=username).first():
                raise HiringError(409, "That username is taken. Choose another.")
        else:
            base = _username_base(request.company_name)
            username = base
            while session.query(HiringPartner).filter_by(username=username).first():
                username = f"{base}{secrets.randbelow(9000) + 1000}"
        password = _new_password()
        partner = HiringPartner(
            request_id=request.id, company_name=request.company_name, username=username,
            password_hash=hash_password(password), contact_name=request.contact_name, email=request.email,
            phone=request.phone, website=request.website, industry=request.industry,
        )
        session.add(partner)
        session.flush()
        request.status = "approved"
        request.partner_id = partner.id
        request.reviewed_by = admin_id
        request.reviewed_at = datetime.utcnow()
        session.commit()
        emailed = _send(_credentials_email(partner, password, first=True))
        return {"partner": _partner_dict(partner), "username": username, "password": password, "emailed": emailed}
    finally:
        session.close()


def reject(request_id: str, admin_id: str, note: str = "") -> dict:
    session = db.get_session()
    try:
        request = session.get(HiringPartnerRequest, request_id)
        if request is None:
            raise HiringError(404, "This request no longer exists.")
        if request.status == "approved":
            raise HiringError(409, "This request is approved. Pause the partner account instead.")
        request.status = "rejected"
        request.admin_note = str(note or "").strip()[:1000]
        request.reviewed_by = admin_id
        request.reviewed_at = datetime.utcnow()
        session.commit()
        return _request_dict(request)
    finally:
        session.close()


# ── Partner accounts ─────────────────────────────────────────────────────────

def _partner_dict(partner: HiringPartner) -> dict:
    return {
        "id": partner.id, "company_name": partner.company_name, "username": partner.username,
        "contact_name": partner.contact_name, "email": partner.email, "phone": partner.phone,
        "website": partner.website, "industry": partner.industry, "status": partner.status,
        "last_login_at": _iso(partner.last_login_at), "created_at": _iso(partner.created_at),
    }


def list_partners() -> dict:
    session = db.get_session()
    try:
        partners = session.query(HiringPartner).order_by(HiringPartner.created_at.desc()).all()
        shortlisted = Counter(pid for (pid,) in session.query(HiringShortlist.partner_id).all())
        interests = Counter(pid for (pid,) in session.query(HiringInterest.partner_id).all())
        return {"partners": [{**_partner_dict(p), "shortlisted": shortlisted.get(p.id, 0),
                              "interview_requests": interests.get(p.id, 0)} for p in partners]}
    finally:
        session.close()


def reset_password(partner_id: str) -> dict:
    """A new password, returned once and emailed; every open session ends."""
    session = db.get_session()
    try:
        partner = session.get(HiringPartner, partner_id)
        if partner is None:
            raise HiringError(404, "This partner no longer exists.")
        password = _new_password()
        partner.password_hash = hash_password(password)
        partner.session_version = int(partner.session_version or 0) + 1
        session.commit()
        emailed = _send(_credentials_email(partner, password, first=False))
        return {"username": partner.username, "password": password, "emailed": emailed}
    finally:
        session.close()


def set_status(partner_id: str, active: bool) -> dict:
    session = db.get_session()
    try:
        partner = session.get(HiringPartner, partner_id)
        if partner is None:
            raise HiringError(404, "This partner no longer exists.")
        partner.status = "active" if active else "suspended"
        if not active:
            partner.session_version = int(partner.session_version or 0) + 1
        session.commit()
        return _partner_dict(partner)
    finally:
        session.close()


def authenticate(username: str, password: str) -> HiringPartner:
    session = db.get_session()
    try:
        partner = session.query(HiringPartner).filter_by(username=username.strip().lower()).first()
        if partner is None or not verify_password(password, partner.password_hash):
            raise HiringError(401, "Incorrect username or password.")
        if partner.status != "active":
            raise HiringError(403, "This partner account is paused. Please contact SkillDARA.")
        partner.last_login_at = datetime.utcnow()
        session.commit()
        session.refresh(partner)
        session.expunge(partner)
        return partner
    finally:
        session.close()


def get_partner(partner_id: str) -> dict:
    session = db.get_session()
    try:
        partner = session.get(HiringPartner, partner_id)
        if partner is None:
            raise HiringError(401, "Please log in again.")
        return _partner_dict(partner)
    finally:
        session.close()


def change_password(partner_id: str, current: str, new: str) -> dict:
    if len(new) < MIN_PASSWORD or len(new) > 128:
        raise HiringError(400, f"Use at least {MIN_PASSWORD} characters for the new password.")
    session = db.get_session()
    try:
        partner = session.get(HiringPartner, partner_id)
        if partner is None or not verify_password(current, partner.password_hash):
            raise HiringError(400, "Your current password is not right.")
        partner.password_hash = hash_password(new)
        partner.session_version = int(partner.session_version or 0) + 1
        session.commit()
        return {"session_version": partner.session_version}
    finally:
        session.close()


# ── Talent pool ──────────────────────────────────────────────────────────────

def _eligible_scores() -> dict[str, tuple[float, datetime]]:
    """user id -> (readiness, when) for every learner a partner may see."""
    from app.readiness import leaderboard

    scores = {uid: value for uid, value in leaderboard._all_scores().items() if value[0] >= MIN_READINESS}
    if not scores:
        return {}
    session = db.get_session()
    try:
        ids = list(scores)
        hidden = {uid for (uid,) in session.query(HiringOptOut.user_id).filter(HiringOptOut.user_id.in_(ids)).all()}
        admins = {uid for (uid,) in session.query(User.id).filter(User.id.in_(ids), User.is_admin.is_(True)).all()}
        staff = {uid for (uid,) in session.query(OrganizationMember.user_id)
                 .filter(OrganizationMember.user_id.in_(ids), OrganizationMember.role.in_(STAFF_ROLES)).all()}
    finally:
        session.close()
    return {uid: value for uid, value in scores.items() if uid not in hidden | admins | staff}


def _areas(snapshot) -> list[dict]:
    from app.readiness import service as readiness_service

    if snapshot is None or not isinstance((snapshot.areas or {}).get("areas"), list):
        return []
    return readiness_service.scored(snapshot)["areas"]


def _card_base(session, user_ids: list[str]) -> dict[str, dict]:
    """Name, college and profile of each learner, for cards and the detail page."""
    users = {u.id: u for u in session.query(User).filter(User.id.in_(user_ids)).all()}
    profiles = {p.user_id: p for p in session.query(LearnerProfile).filter(LearnerProfile.user_id.in_(user_ids)).all()}
    members = {m.user_id: m for m in session.query(OrganizationMember).filter(OrganizationMember.user_id.in_(user_ids)).all()}
    org_ids = {m.organization_id for m in members.values()}
    orgs = {o.id: o.name for o in session.query(Organization).filter(Organization.id.in_(org_ids)).all()} if org_ids else {}
    result = {}
    for uid in user_ids:
        user = users.get(uid)
        if user is None:
            continue
        profile, member = profiles.get(uid), members.get(uid)
        result[uid] = {
            "id": uid, "name": _clean(user.name, 120) or "SkillDARA learner",
            "college": orgs.get(member.organization_id) if member else None,
            "department": member.department if member else None,
            "year": member.year if member else None,
            "target_role": (profile.target_role if profile else "") or "",
            "degree": (profile.degree if profile else "") or "",
            "experience": (profile.experience if profile else "fresher") or "fresher",
            "skills": list(profile.skills or []) if profile else [],
            "member_since": _iso(user.created_at),
        }
    return result


def _area_summary(areas: list[dict]) -> list[dict]:
    return [{"key": a.get("agent_name"), "label": a.get("label"), "score": a.get("score"),
             "status": a.get("status"), "weight": a.get("weight")} for a in areas]


def _strengths(areas: list[dict], limit: int = 3) -> list[str]:
    ranked = sorted((a for a in areas if a.get("status") == "assessed"), key=lambda a: -(a.get("score") or 0))
    out: list[str] = []
    for area in ranked:
        for item in area.get("strengths") or []:
            if item not in out:
                out.append(item)
            if len(out) == limit:
                return out
    return out


def _partner_marks(session, partner_id: str) -> tuple[set[str], set[str]]:
    shortlisted = {uid for (uid,) in session.query(HiringShortlist.user_id).filter_by(partner_id=partner_id).all()}
    requested = {uid for (uid,) in session.query(HiringInterest.user_id).filter_by(partner_id=partner_id).all()}
    return shortlisted, requested


def talent(partner_id: str, q: str = "", role: str = "", college: str = "", skill: str = "",
           min_score: float | None = None, sort: str = "score", shortlisted_only: bool = False,
           page: int = 1, limit: int = 24) -> dict:
    from app.learner import avatar
    from app.readiness import service as readiness_service

    scores = _eligible_scores()
    ids = list(scores)
    session = db.get_session()
    try:
        base = _card_base(session, ids)
        shortlisted, requested = _partner_marks(session, partner_id)
    finally:
        session.close()
    snapshots = readiness_service.latest_for(ids)

    everyone = []
    for uid, info in base.items():
        score, reached = scores[uid]
        areas = _areas(snapshots.get(uid))
        everyone.append({
            **info, "score": round(score, 1), "band": readiness_service.band_for(score, 1),
            "band_label": readiness_service.BAND_LABELS[readiness_service.band_for(score, 1)],
            "areas": _area_summary(areas), "strengths": _strengths(areas),
            "assessed": sum(1 for a in areas if a.get("status") == "assessed"), "total_areas": len(readiness_service.AREAS),
            "updated_at": _iso(reached), "shortlisted": uid in shortlisted, "interview_requested": uid in requested,
        })

    stats = _pool_stats(everyone, shortlisted)
    facets = {
        "roles": [r for r, _ in Counter(c["target_role"] for c in everyone if c["target_role"]).most_common(30)],
        "colleges": sorted({c["college"] for c in everyone if c["college"]}),
        "skills": [s for s, _ in Counter(s for c in everyone for s in c["skills"]).most_common(30)],
    }

    q, role, college, skill = q.strip().lower(), role.strip().lower(), college.strip().lower(), skill.strip().lower()
    rows = []
    for card in everyone:
        if shortlisted_only and not card["shortlisted"]:
            continue
        if min_score is not None and card["score"] < min_score:
            continue
        if role and role != card["target_role"].lower():
            continue
        if college and college != (card["college"] or "").lower():
            continue
        if skill and skill not in (s.lower() for s in card["skills"]):
            continue
        if q:
            haystack = " ".join([card["name"], card["target_role"], card["degree"], card["college"] or "", *card["skills"]]).lower()
            if q not in haystack:
                continue
        rows.append(card)
    if sort == "recent":
        rows.sort(key=lambda c: c["updated_at"] or "", reverse=True)
    elif sort == "name":
        rows.sort(key=lambda c: c["name"].lower())
    else:
        rows.sort(key=lambda c: (-c["score"], c["name"].lower()))

    total = len(rows)
    start = (page - 1) * limit
    page_rows = rows[start:start + limit]
    pictures = avatar.thumbs([c["id"] for c in page_rows])
    for card in page_rows:
        card["avatar"] = pictures.get(card["id"])
    return {"min_readiness": MIN_READINESS, "total": total, "page": page, "limit": limit,
            "students": page_rows, "stats": stats, "facets": facets}


def _pool_stats(cards: list[dict], shortlisted: set[str]) -> dict:
    buckets = [(75, 80), (80, 85), (85, 90), (90, 95), (95, 100.01)]
    distribution = []
    for low, high in buckets:
        if high <= MIN_READINESS:
            continue
        distribution.append({"label": f"{int(low)}–{min(int(high), 100)}",
                             "count": sum(1 for c in cards if low <= c["score"] < high)})
    total = len(cards)
    return {
        "total": total,
        "average": round(sum(c["score"] for c in cards) / total, 1) if total else None,
        "job_ready": sum(1 for c in cards if c["score"] >= 80),
        "colleges": len({c["college"] for c in cards if c["college"]}),
        "shortlisted": sum(1 for c in cards if c["id"] in shortlisted),
        "distribution": distribution,
        "top_roles": [{"label": r, "count": n} for r, n in Counter(c["target_role"] for c in cards if c["target_role"]).most_common(6)],
    }


def _merge_resume(areas: list[dict]) -> dict:
    """Projects, certifications, achievements and skills the agents reported,
    without repeats."""
    merged: dict[str, list] = {"projects": [], "certifications": [], "achievements": [], "skills": []}
    keys = {"projects": "title", "certifications": "name", "achievements": "title"}
    seen: dict[str, set] = {k: set() for k in merged}
    for area in areas:
        block = area.get("resume") or {}
        for kind, field in keys.items():
            for item in block.get(kind) or []:
                name = str(item.get(field) or "").strip().lower()
                if name and name not in seen[kind]:
                    seen[kind].add(name)
                    merged[kind].append(item)
        for skill in block.get("skills") or []:
            if skill.lower() not in seen["skills"]:
                seen["skills"].add(skill.lower())
                merged["skills"].append(skill)
    return merged


def student(partner_id: str, user_id: str) -> dict:
    """One learner's full profile and performance, if they are in the pool."""
    from app.learner import avatar
    from app.readiness import service as readiness_service

    scores = _eligible_scores()
    if user_id not in scores:
        raise HiringError(404, "This learner is not in the talent pool right now.")
    score, reached = scores[user_id]
    session = db.get_session()
    try:
        info = _card_base(session, [user_id]).get(user_id)
        shortlisted, requested = _partner_marks(session, partner_id)
    finally:
        session.close()
    if info is None:
        raise HiringError(404, "This learner is not in the talent pool right now.")
    areas = _areas(readiness_service.latest_for([user_id]).get(user_id))
    band = readiness_service.band_for(score, 1)
    detail_areas = [{
        "key": a.get("agent_name"), "label": a.get("label"), "weight": a.get("weight"), "score": a.get("score"),
        "status": a.get("status"), "level": a.get("level") if a.get("leveled", True) else None,
        "levels_completed": a.get("levels_completed") or [], "strengths": a.get("strengths") or [],
        "gaps": a.get("gaps") or [], "activity_count": a.get("activity_count") or 0,
        "last_activity_at": a.get("last_activity_at"),
        "recent": (a.get("recent") or [])[:5],
    } for a in areas]
    resume = _merge_resume(areas)
    skills = list(dict.fromkeys([*info["skills"], *resume.pop("skills")]))[:24]
    history = [h for h in readiness_service.history(user_id) if h.get("overall") is not None]
    return {
        **info, "skills": skills, "avatar": avatar.get(user_id),
        "score": round(score, 1), "band": band, "band_label": readiness_service.BAND_LABELS[band],
        "updated_at": _iso(reached), "areas": detail_areas,
        "assessed": sum(1 for a in areas if a.get("status") == "assessed"), "total_areas": len(readiness_service.AREAS),
        "strengths": _strengths(areas, 6), "resume": resume, "history": history,
        "shortlisted": user_id in shortlisted, "interview_requested": user_id in requested,
        "min_readiness": MIN_READINESS,
    }


def set_shortlisted(partner_id: str, user_id: str, on: bool) -> dict:
    if on and user_id not in _eligible_scores():
        raise HiringError(404, "This learner is not in the talent pool right now.")
    session = db.get_session()
    try:
        row = session.get(HiringShortlist, {"partner_id": partner_id, "user_id": user_id})
        if on and row is None:
            session.add(HiringShortlist(partner_id=partner_id, user_id=user_id))
        elif not on and row is not None:
            session.delete(row)
        session.commit()
    finally:
        session.close()
    return {"user_id": user_id, "shortlisted": on}


def request_interview(partner_id: str, user_id: str, role: str = "", message: str = "") -> dict:
    """Tells the team the partner wants to meet this learner; the team has the
    learner's contact details and arranges it."""
    if user_id not in _eligible_scores():
        raise HiringError(404, "This learner is not in the talent pool right now.")
    session = db.get_session()
    try:
        if session.query(HiringInterest).filter_by(partner_id=partner_id, user_id=user_id).first():
            raise HiringError(409, "You have already asked to interview this learner. Our team will be in touch.")
        partner = session.get(HiringPartner, partner_id)
        learner = session.get(User, user_id)
        interest = HiringInterest(partner_id=partner_id, user_id=user_id, role=_clean(role, 200),
                                  message=str(message or "").strip()[:2000])
        session.add(interest)
        session.commit()
        if partner is not None and learner is not None and _send(_interest_email(partner, learner, interest)):
            interest.emailed = True
            session.commit()
        return {"user_id": user_id, "interview_requested": True}
    finally:
        session.close()


# ── Learner side ─────────────────────────────────────────────────────────────

def visibility(user_id: str) -> dict:
    from app.readiness import leaderboard

    session = db.get_session()
    try:
        hidden = session.get(HiringOptOut, user_id) is not None
    finally:
        session.close()
    score = leaderboard._all_scores().get(user_id, (None, None))[0]
    return {"hidden": hidden, "score": score, "min_readiness": MIN_READINESS,
            "eligible": score is not None and score >= MIN_READINESS}


def set_hidden(user_id: str, hidden: bool) -> dict:
    session = db.get_session()
    try:
        row = session.get(HiringOptOut, user_id)
        if hidden and row is None:
            session.add(HiringOptOut(user_id=user_id))
        elif not hidden and row is not None:
            session.delete(row)
        session.commit()
    finally:
        session.close()
    return visibility(user_id)


def purge(user_id: str) -> None:
    """A deleted account leaves no trace in partners' lists."""
    session = db.get_session()
    try:
        session.query(HiringShortlist).filter_by(user_id=user_id).delete()
        session.query(HiringInterest).filter_by(user_id=user_id).delete()
        session.query(HiringOptOut).filter_by(user_id=user_id).delete()
        session.commit()
    finally:
        session.close()


# ── Email ────────────────────────────────────────────────────────────────────

def _send(message: EmailMessage | None) -> bool:
    settings = _smtp_settings()
    if message is None or settings is None:
        if settings is None:
            logger.warning("hiring email not sent: SMTP is not configured")
        return False
    message["From"] = f"SkillDARA <{settings['sender']}>"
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
        logger.warning("hiring email not sent: %s", type(exc).__name__)
        return False


def _html(title: str, intro: str, rows: list[tuple[str, str]], outro: str = "") -> str:
    table = "".join(
        f'<tr><td style="padding:8px 14px;color:#64748b;white-space:nowrap;vertical-align:top">{html.escape(label)}</td>'
        f'<td style="padding:8px 14px;color:#0f172a"><b>{html.escape(value)}</b></td></tr>' for label, value in rows
    )
    return f"""<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
<div style="background:linear-gradient(120deg,#1d4ed8,#4f46e5 55%,#7c3aed);color:#fff;padding:22px 26px;border-radius:16px 16px 0 0">
<div style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;opacity:.85">SkillDARA Hiring Partners</div>
<h2 style="margin:6px 0 0;font-size:22px">{html.escape(title)}</h2></div>
<div style="border:1px solid #e2e8f0;border-top:0;border-radius:0 0 16px 16px;padding:22px 26px">
<p style="line-height:1.6;margin:0 0 14px">{intro}</p>
<table style="border-collapse:collapse;width:100%;background:#f8faff;border-radius:12px">{table}</table>
{f'<p style="line-height:1.6;margin:16px 0 0">{outro}</p>' if outro else ''}
</div></div>"""


def _request_rows(r: HiringPartnerRequest) -> list[tuple[str, str]]:
    return [
        ("Company", r.company_name), ("Website", r.website or "Not given"), ("Industry", r.industry or "Not given"),
        ("Company size", r.company_size or "Not given"), ("City", r.city or "Not given"),
        ("Contact person", f"{r.contact_name}" + (f" ({r.designation})" if r.designation else "")),
        ("Email", r.email), ("Phone", r.phone), ("Roles", r.roles),
        ("Openings", str(r.openings) if r.openings else "Not given"),
        ("Skills wanted", ", ".join(r.skills or []) or "Not given"),
        ("Employment type", ", ".join(EMPLOYMENT_TYPES.get(t, t) for t in r.employment_types or []) or "Not given"),
        ("Job locations", r.locations or "Not given"),
    ]


def _team_request_email(r: HiringPartnerRequest) -> EmailMessage:
    rows = _request_rows(r)
    message = EmailMessage()
    message["Subject"] = f"New hiring partner request: {r.company_name}"
    message["To"] = TEAM_EMAIL
    message["Reply-To"] = r.email
    message.set_content(
        "A company asked to collaborate with SkillDARA to hire students.\n\n"
        + "\n".join(f"{label}: {value}" for label, value in rows)
        + f"\n\nMessage:\n{r.message or '(none)'}\n\nApprove or reject it in Admin → Hiring partners.\n"
    )
    message.add_alternative(_html(
        "New collaboration request",
        f"<b>{html.escape(r.company_name)}</b> wants to hire SkillDARA's job-ready students. "
        "Review it in <b>Admin → Hiring partners</b>; approving it creates their login.",
        rows + [("Message", r.message or "(none)")],
        "Reply to this email to reach the company directly.",
    ), subtype="html")
    return message


def _receipt_email(r: HiringPartnerRequest) -> EmailMessage:
    message = EmailMessage()
    message["Subject"] = "We received your SkillDARA hiring partner request"
    message["To"] = r.email
    message["Reply-To"] = TEAM_EMAIL
    message.set_content(
        f"Hi {r.contact_name},\n\nThank you for your interest in hiring through SkillDARA. "
        f"Our partnerships team is reviewing the request from {r.company_name} and will email your login "
        "details once it is approved, usually within 1-2 business days.\n\nTeam SkillDARA\n"
    )
    message.add_alternative(_html(
        "Thank you for reaching out",
        f"Hi {html.escape(r.contact_name)}, thank you for your interest in hiring through SkillDARA. "
        f"Our partnerships team is reviewing the request from <b>{html.escape(r.company_name)}</b>. "
        "Once it is approved we will email your partner portal login, usually within 1–2 business days.",
        [("Company", r.company_name), ("Roles", r.roles)],
        "Questions? Just reply to this email.<br>— Team SkillDARA",
    ), subtype="html")
    return message


def _credentials_email(partner: HiringPartner, password: str, first: bool) -> EmailMessage | None:
    if not _EMAIL.match(partner.email or ""):
        return None
    message = EmailMessage()
    message["Subject"] = ("Welcome to SkillDARA Hiring Partners: your login" if first
                          else "Your new SkillDARA partner portal password")
    message["To"] = partner.email
    message["Reply-To"] = TEAM_EMAIL
    lead = ("Your collaboration request is approved. You can now browse SkillDARA's job-ready students "
            if first else "Your partner portal password was reset. ")
    message.set_content(
        f"Hi {partner.contact_name or partner.company_name},\n\n{lead}\n\nPortal: {PORTAL_URL}\n"
        f"Username: {partner.username}\nPassword: {password}\n\n"
        "Please change your password after you log in.\n\nTeam SkillDARA\n"
    )
    message.add_alternative(_html(
        "Your partner portal is ready" if first else "Your new password",
        f"Hi {html.escape(partner.contact_name or partner.company_name)}, {html.escape(lead)}"
        f"— every student in the portal has a verified Job Readiness Score of {int(MIN_READINESS)}% or more.",
        [("Portal", PORTAL_URL), ("Username", partner.username), ("Password", password)],
        f'<a href="{html.escape(PORTAL_URL)}" style="display:inline-block;background:#4f46e5;color:#fff;'
        'padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:700">Open the partner portal</a>'
        '<br><br><span style="color:#64748b;font-size:13px">Please change your password after you log in.</span>',
    ), subtype="html")
    return message


def _interest_email(partner: HiringPartner, learner: User, interest: HiringInterest) -> EmailMessage:
    profile = None
    session = db.get_session()
    try:
        profile = session.get(LearnerProfile, learner.id)
    finally:
        session.close()
    score = _eligible_scores().get(learner.id, (None, None))[0]
    rows = [
        ("Company", partner.company_name), ("Company contact", f"{partner.contact_name} · {partner.email} · {partner.phone}"),
        ("Role", interest.role or "Not given"),
        ("Student", learner.name), ("Student email", learner.email), ("Student mobile", learner.mobile or "Not given"),
        ("Target role", (profile.target_role if profile else "") or "Not given"),
        ("Job readiness", f"{score:.0f}/100" if score is not None else "Not available"),
    ]
    message = EmailMessage()
    message["Subject"] = f"Interview request: {partner.company_name} → {learner.name}"
    message["To"] = TEAM_EMAIL
    if _EMAIL.match(partner.email or ""):
        message["Reply-To"] = partner.email
    message.set_content(
        "A hiring partner wants to interview a SkillDARA student. Please contact both to arrange it.\n\n"
        + "\n".join(f"{label}: {value}" for label, value in rows)
        + f"\n\nMessage from the company:\n{interest.message or '(none)'}\n"
    )
    message.add_alternative(_html(
        "Interview request",
        f"<b>{html.escape(partner.company_name)}</b> wants to interview <b>{html.escape(learner.name)}</b>. "
        "The company does not have the student's contact details; please reach out to both to arrange it.",
        rows + [("Message", interest.message or "(none)")],
    ), subtype="html")
    return message
