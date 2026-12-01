"""Organizations: a college or company registers, adds its learners, and
monitors their readiness and levels.

Two ways in for a learner: an admin creates the account (bulk add, with a
one-time password the admin hands over), or the learner joins with the
organization's join code. Joining is the learner's consent (DPDP Act 2023):
the join screen says the organization's admins will see their readiness,
levels, activity and chats, and the time of joining (or, for an account the
organization created, of the learner's own first sign-in) is recorded in
progress_shared_at. Leaving the organization ends the sharing. A member who
joined before this rule, without agreeing, stays private until they agree.
"""
from __future__ import annotations

import re
import secrets
from datetime import datetime
from typing import NamedTuple

from sqlalchemy import func

from app import db
from app.auth.security import hash_password
from app.learner import levels as level_rules
from app.learner import service as learner_service
from app.models import Organization, OrganizationMember, OrgJoinCode, OrgJoinRequest, User
from app.organizations import coins
from app.readiness import service as readiness_service

ROLES = ("owner", "admin", "staff", "member")
# Owners and admins manage the organization: staff logins, admins, members.
ADMIN_ROLES = ("owner", "admin")
# Staff also look after the students: lists, approvals, levels, codes.
STAFF_ROLES = ("owner", "admin", "staff")
# Coins given once to each admin, staff login and student (organizations/coins.py).
COIN_FIELDS = ("admin_coins", "staff_coins", "student_coins")
KINDS = ("college", "university", "training_institute", "company", "other")
# A deleted organization keeps its row (see delete_for_platform).
DELETED = "deleted"
MAX_BULK = 200
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class OrgError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def _new_join_code() -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))


def unique_join_code(session) -> str:
    """A code no join code or organization anywhere has ever used."""
    while True:
        code = _new_join_code()
        if (session.query(OrgJoinCode.id).filter_by(code=code).first() is None
                and session.query(Organization.id).filter_by(join_code=code).first() is None):
            return code


def _temporary_password() -> str:
    return secrets.token_urlsafe(9)


def _org_dict(org: Organization, member_count: int | None = None) -> dict:
    return {
        "id": org.id, "name": org.name, "kind": org.kind, "join_code": org.join_code,
        "member_limit": org.member_limit, "member_count": member_count, "status": org.status or "active",
        **{field: getattr(org, field) or 0 for field in COIN_FIELDS},
        "created_at": org.created_at.isoformat() if org.created_at else None,
    }


def _class_of(member: OrganizationMember) -> dict:
    return {"department": member.department, "year": member.year, "section": member.section}


def _membership(session, user_id: str) -> OrganizationMember | None:
    return session.query(OrganizationMember).filter_by(user_id=user_id).first()


class MemberOrg(NamedTuple):
    id: str
    calls_per_minute: int
    enabled_agents: list | None
    role: str


def organization_of(user_id: str) -> MemberOrg | None:
    """The active organization a user belongs to, with what the gateway
    needs on every agent call (one small indexed query), else None."""
    session = db.get_session()
    try:
        row = (session.query(Organization.id, Organization.calls_per_minute, Organization.enabled_agents, OrganizationMember.role)
               .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
               .filter(OrganizationMember.user_id == user_id, Organization.status == "active").first())
        return MemberOrg(row[0], int(row[1] or 0), row[2], row[3]) if row else None
    finally:
        session.close()


def _count(session, org_id: str) -> int:
    return session.query(OrganizationMember).filter_by(organization_id=org_id).count()


# A member limit of 0 means unlimited.
UNLIMITED_ROOM = 10 ** 9


def is_full(org: Organization, member_count: int) -> bool:
    return bool(org.member_limit) and member_count >= org.member_limit


def no_student_seat(session, org: Organization) -> bool:
    """Every seat of the college's licence is taken (no licence: never)."""
    from app.organizations import licences

    left = licences.seats_left(session, org)
    return left is not None and left <= 0


SEATS_FULL = "Every seat of this college's licence is taken. Please ask your college to add seats."


def _limit(value, default: int) -> int:
    """A member limit from the form: 0 (unlimited) or 1..100000."""
    try:
        number = int(value)
    except (TypeError, ValueError):
        return default
    return 0 if number <= 0 else min(number, 100000)


def my_organization(user_id: str) -> dict | None:
    session = db.get_session()
    try:
        member = _membership(session, user_id)
        if member is None:
            return None
        org = session.get(Organization, member.organization_id)
        data = _org_dict(org, _count(session, org.id))
        if member.role not in STAFF_ROLES:
            data.pop("join_code")
        # The agents this college lets its students use (None: all), and its own address.
        data["enabled_agents"] = org.enabled_agents
        data["slug"] = org.slug
        return {
            "organization": data, "role": member.role, "member_id": member.id,
            "external_id": member.external_id,
            "progress_shared": member.progress_shared_at is not None,
            **_class_of(member),
        }
    finally:
        session.close()


def create_for_platform(name: str, kind: str, admin_name: str, admin_email: str, member_limit: int, created_by: str,
                        coin_amounts: dict | None = None) -> dict:
    """Only SkillDARA's platform admin creates organizations, each with its
    first admin login (the owner). A new owner account gets a one-time
    password, returned here once; an existing account is made the owner."""
    name = " ".join(name.split())[:255]
    email = admin_email.strip().lower()
    if len(name) < 2:
        raise OrgError(400, "Enter the organization's name.")
    if not _EMAIL.match(email):
        raise OrgError(400, "Enter a valid email for the organization's admin.")
    session = db.get_session()
    try:
        user = session.query(User).filter_by(email=email).first()
        password = None
        if user is None:
            password = _temporary_password()
            user = User(name=" ".join(admin_name.split())[:255] or email.split("@")[0], email=email,
                        password_hash=hash_password(password))
            session.add(user)
            session.flush()
        elif _membership(session, user.id) is not None:
            raise OrgError(409, f"{email} already belongs to an organization.")
        org = Organization(name=name, kind=kind if kind in KINDS else "other", join_code=unique_join_code(session),
                           created_by=created_by, member_limit=_limit(member_limit, 1000),
                           **{field: coins.clean(value) for field, value in (coin_amounts or {}).items() if field in COIN_FIELDS})
        session.add(org)
        session.flush()
        session.add(OrgJoinCode(organization_id=org.id, code=org.join_code, label="General", created_by=created_by))
        session.add(OrganizationMember(organization_id=org.id, user_id=user.id, role="owner"))
        session.commit()
        org_id, owner_id = org.id, user.id
        result = {
            "organization": _org_dict(org, 1),
            "admin": {"name": user.name, "email": email, "status": "created" if password else "attached",
                      "temporary_password": password},
        }
    finally:
        session.close()
    result["admin"]["coins"] = coins.grant(org_id, owner_id, "owner")
    return result


def set_status(org_id: str, status: str | None, member_limit: int | None = None, coin_amounts: dict | None = None,
               name: str | None = None, kind: str | None = None, calls_per_minute: int | None = None,
               parent_id: str | None = None) -> dict:
    """Platform admin: suspend or reactivate an organization, rename it,
    change its type, its limit or the coins it gives (from now on; see
    coins.grant_current_members). A None leaves that setting as it is."""
    if status is not None and status not in ("active", "suspended"):
        raise OrgError(400, "Status must be active or suspended.")
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        if org is None or org.status == DELETED:
            raise OrgError(404, "No such organization.")
        if status is not None:
            org.status = status
        if name is not None:
            cleaned = " ".join(name.split())[:255]
            if len(cleaned) < 2:
                raise OrgError(400, "Enter the organization's name.")
            org.name = cleaned
        if kind is not None:
            org.kind = kind if kind in KINDS else "other"
        if member_limit is not None:
            org.member_limit = _limit(member_limit, org.member_limit)
        for field, value in (coin_amounts or {}).items():
            if field in COIN_FIELDS and value is not None:
                setattr(org, field, coins.clean(value))
        if calls_per_minute is not None:
            org.calls_per_minute = max(0, min(int(calls_per_minute), 1_000_000))
        if parent_id is not None:
            from app.organizations import reports

            org.parent_id = reports.check_parent(session, org, parent_id)
        session.commit()
        return {**_org_dict(org, _count(session, org.id)), "calls_per_minute": org.calls_per_minute or 0,
                "parent_id": org.parent_id}
    finally:
        session.close()


def delete_for_platform(org_id: str) -> dict:
    """Platform admin: delete an organization. It leaves the list and its
    admins, staff and join codes stop working. Its members are released --
    each as if they had left -- so they can join another organization.

    Nothing a learner did is erased: the organization's row is kept (marked
    deleted) with its assessments, knowledge tests and every attempt on
    them, and accounts and coins are untouched. (A real DELETE would cascade
    through assessments to learners' attempts.)"""
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        if org is None or org.status == DELETED:
            raise OrgError(404, "No such organization.")
        from app.organizations import licences

        licences.clear_organization(session, org_id)
        released = session.query(OrganizationMember).filter_by(organization_id=org_id).delete()
        session.query(OrgJoinRequest).filter_by(organization_id=org_id).delete()
        session.query(OrgJoinCode).filter_by(organization_id=org_id).update({"active": False})
        org.status = DELETED
        name = org.name
        session.commit()
    finally:
        session.close()
    return {"deleted": org_id, "name": name, "members_released": released}


def find_code(session, code: str) -> tuple[Organization, OrgJoinCode | None]:
    """The organization (and its join code row) for a code someone typed."""
    entry = session.query(OrgJoinCode).filter_by(code=code).first()
    if entry is not None:
        if not entry.active:
            raise OrgError(410, "This join code is no longer active. Ask your organization for a new one.")
        org = session.get(Organization, entry.organization_id)
    else:
        # Codes from before join codes had their own table.
        org = session.query(Organization).filter_by(join_code=code).first()
    if org is None:
        raise OrgError(404, "No organization has that join code.")
    if (org.status or "active") != "active":
        raise OrgError(403, "This organization is not accepting members right now.")
    return org, entry


def clean_class_value(value: str | None, limit: int) -> str | None:
    cleaned = " ".join(str(value or "").split())[:limit]
    return cleaned or None


def join(user_id: str, join_code: str, share_progress: bool = True, department: str | None = None,
         year: str | None = None, section: str | None = None) -> dict:
    """Joining is consent to share (see the module docstring); share_progress
    is accepted for older clients and ignored. A code that carries a class
    places the learner there; otherwise their own choices are used."""
    from app.organizations import classes, roster

    code = join_code.strip().upper()
    session = db.get_session()
    try:
        if _membership(session, user_id) is not None:
            raise OrgError(409, "You already belong to an organization.")
        org, entry = find_code(session, code)
        if is_full(org, _count(session, org.id)):
            raise OrgError(409, "This organization has reached its member limit.")
        if no_student_seat(session, org):
            raise OrgError(409, SEATS_FULL)
        chosen = {
            "department": entry.department if entry and entry.department else clean_class_value(department, 120),
            "year": entry.year if entry and entry.year else clean_class_value(year, 40),
            "section": entry.section if entry and entry.section else clean_class_value(section, 40),
        }
        user = session.get(User, user_id)
        if user is None or not roster.is_listed(session, org.id, user, entry):
            # Only students whose email the staff (or admin) added may join
            # with their code; anyone else is refused, with no request made.
            raise OrgError(403, roster.not_listed_message(org, user))
        roster.drop_request(session, user_id)
        session.add(OrganizationMember(
            organization_id=org.id, user_id=user_id, role="member", progress_shared_at=datetime.utcnow(),
            join_code_id=entry.id if entry else None, **chosen,
        ))
        classes.remember_options(session, org.id, chosen)
        org_id = org.id
        session.commit()
    finally:
        session.close()
    coins.grant(org_id, user_id, "member")
    return my_organization(user_id)


def set_sharing(user_id: str, share: bool) -> dict:
    session = db.get_session()
    try:
        member = _membership(session, user_id)
        if member is None:
            raise OrgError(404, "You are not part of an organization.")
        member.progress_shared_at = datetime.utcnow() if share else None
        session.commit()
    finally:
        session.close()
    return my_organization(user_id)


def leave(user_id: str) -> None:
    session = db.get_session()
    try:
        member = _membership(session, user_id)
        if member is None:
            raise OrgError(404, "You are not part of an organization.")
        if member.role == "owner":
            owners = session.query(OrganizationMember).filter_by(organization_id=member.organization_id, role="owner").count()
            if owners <= 1:
                raise OrgError(409, "Make another member an owner before leaving, or delete the organization.")
        session.delete(member)
        session.commit()
    finally:
        session.close()
    from app.organizations import licences

    licences.clear(user_id)


def _require_admin(session, user_id: str, org_id: str, managers_only: bool = False,
                   read_only: bool = False) -> OrganizationMember:
    """This organization's owner, admin or staff -- only owner or admin when
    managers_only -- or SkillDARA's platform admin, who acts as an owner of
    every organization. With read_only (totals for a university's report,
    never a write), the owner or an admin of the college's university too."""
    member = _membership(session, user_id)
    org = session.get(Organization, org_id)
    if org is None:
        raise OrgError(404, "No such organization.")
    if (read_only and org.parent_id and member is not None and member.organization_id == org.parent_id
            and member.role in ADMIN_ROLES):
        return OrganizationMember(organization_id=org_id, user_id=user_id, role="owner")
    allowed = ADMIN_ROLES if managers_only else STAFF_ROLES
    if member is not None and member.organization_id == org_id and member.role in allowed:
        if (org.status or "active") != "active":
            raise OrgError(403, "This organization is suspended. Contact SkillDARA.")
        return member
    user = session.get(User, user_id)
    if user is not None and user.is_admin:
        # Not added to the session: it only carries the owner role.
        return OrganizationMember(organization_id=org_id, user_id=user_id, role="owner")
    if member is not None and member.organization_id == org_id and member.role in STAFF_ROLES:
        raise OrgError(403, "Only this organization's admins can do that; ask an admin.")
    raise OrgError(403, "Only this organization's admins can do that.")


def staff_students(session, staff_user_id: str, org_id: str) -> set[str]:
    """The learners a staff member looks after: those who joined with one of
    their join codes, or who are on the student list they uploaded."""
    from app.models import OrgRosterEntry

    code_ids = [row.id for row in session.query(OrgJoinCode.id).filter_by(organization_id=org_id, created_by=staff_user_id).all()]
    users = set()
    if code_ids:
        users |= {row.user_id for row in session.query(OrganizationMember.user_id)
                  .filter(OrganizationMember.organization_id == org_id, OrganizationMember.join_code_id.in_(code_ids)).all()}
    emails = [row.email for row in session.query(OrgRosterEntry.email).filter_by(organization_id=org_id, uploaded_by=staff_user_id).all()]
    if emails:
        users |= {row.user_id for row in session.query(OrganizationMember.user_id)
                  .join(User, User.id == OrganizationMember.user_id)
                  .filter(OrganizationMember.organization_id == org_id, func.lower(User.email).in_(emails)).all()}
    return users


def visible_user_ids(session, viewer: OrganizationMember, org_id: str) -> set[str] | None:
    """Whose details this viewer may see: None for everyone (owner, admin,
    SkillDARA), or a staff member's own students."""
    return staff_students(session, viewer.user_id, org_id) if viewer.role == "staff" else None


def _require_visible(session, viewer: OrganizationMember, org_id: str, member: OrganizationMember) -> None:
    visible = visible_user_ids(session, viewer, org_id)
    if visible is not None and member.user_id not in visible:
        raise OrgError(404, "No such student among yours. Staff see the students who joined with their join codes.")


def require_admin(user_id: str, org_id: str, managers_only: bool = False) -> str:
    """Raises unless the user may look after this organization's students
    (managers_only: may manage the organization itself); returns their role."""
    session = db.get_session()
    try:
        return _require_admin(session, user_id, org_id, managers_only).role
    finally:
        session.close()


def _member_in_org(session, org_id: str, member_id: str) -> OrganizationMember:
    member = session.get(OrganizationMember, member_id)
    if member is None or member.organization_id != org_id:
        raise OrgError(404, "No such member in this organization.")
    return member


def add_members(admin_id: str, org_id: str, rows: list[dict]) -> list[dict]:
    """Create (or attach) member accounts. A new account gets a one-time
    password, returned here once for the admin to hand over; the learner
    accepts the platform consent and chooses whether to share progress at
    first sign-in."""
    if not rows:
        raise OrgError(400, "Add at least one member.")
    if len(rows) > MAX_BULK:
        raise OrgError(400, f"Add at most {MAX_BULK} members at a time.")
    session = db.get_session()
    results: list[dict] = []
    added: list[str] = []
    try:
        _require_admin(session, admin_id, org_id, managers_only=True)
        org = session.get(Organization, org_id)
        room = UNLIMITED_ROOM if not org.member_limit else org.member_limit - _count(session, org_id)
        from app.organizations import licences

        seats = licences.seats_left(session, org)
        if seats is not None:
            room = min(room, seats)
        for row in rows:
            email = str(row.get("email") or "").strip().lower()
            name = " ".join(str(row.get("name") or "").split())[:255] or email.split("@")[0]
            external_id = (str(row.get("external_id") or "").strip()[:64]) or None
            if not _EMAIL.match(email):
                results.append({"email": email, "status": "invalid_email"})
                continue
            if room <= 0:
                results.append({"email": email, "status": "limit_reached"})
                continue
            user = session.query(User).filter_by(email=email).first()
            password = None
            if user is None:
                password = _temporary_password()
                # consent_accepted_at stays empty: the learner gives their own
                # consent at first sign-in (POST /learner/consent).
                user = User(name=name, email=email, password_hash=hash_password(password))
                session.add(user)
                session.flush()
                status = "created"
            else:
                existing = _membership(session, user.id)
                if existing is not None:
                    results.append({"email": email, "status": "already_in_organization" if existing.organization_id == org_id else "in_another_organization"})
                    continue
                status = "attached"
            session.add(OrganizationMember(organization_id=org_id, user_id=user.id, role="member", external_id=external_id))
            added.append(user.id)
            room -= 1
            results.append({"email": email, "name": name, "status": status, "temporary_password": password})
        session.commit()
    finally:
        session.close()
    for user_id in added:
        coins.grant(org_id, user_id, "member")
    return results


def add_staff(admin_id: str, org_id: str, name: str, email: str, details: dict | None = None) -> dict:
    """A staff login for this organization (owner or admin only). A new
    account gets a one-time password, returned here once to hand over; an
    existing account in no organization, or a member here, becomes staff."""
    email = email.strip().lower()
    if not _EMAIL.match(email):
        raise OrgError(400, "Enter a valid email for the staff login.")
    session = db.get_session()
    try:
        _require_admin(session, admin_id, org_id, managers_only=True)
        user = session.query(User).filter_by(email=email).first()
        password = None
        if user is None:
            password = _temporary_password()
            user = User(name=" ".join(name.split())[:255] or email.split("@")[0], email=email,
                        password_hash=hash_password(password))
            session.add(user)
            session.flush()
        else:
            existing = _membership(session, user.id)
            if existing is not None:
                if existing.organization_id != org_id:
                    raise OrgError(409, f"{email} already belongs to another organization.")
                if existing.role in ADMIN_ROLES:
                    raise OrgError(409, f"{email} is already an admin here.")
                existing.role = "staff"
                _set_staff_details(existing, details)
                session.commit()
                coins.grant(org_id, existing.user_id, "staff")
                return {"name": user.name, "email": email, "status": "made_staff", "temporary_password": None}
        if is_full(session.get(Organization, org_id), _count(session, org_id)):
            raise OrgError(409, "This organization has reached its member limit.")
        staff = OrganizationMember(organization_id=org_id, user_id=user.id, role="staff")
        _set_staff_details(staff, details)
        session.add(staff)
        session.commit()
        coins.grant(org_id, user.id, "staff")
        return {"name": user.name, "email": email, "status": "created" if password else "attached",
                "temporary_password": password}
    finally:
        session.close()


def _set_staff_details(member: OrganizationMember, details: dict | None) -> None:
    """Department, degree, year, section and class head, for a staff login."""
    if not details:
        return
    member.department = clean_class_value(details.get("department"), 120)
    member.degree = clean_class_value(details.get("degree"), 80)
    member.year = clean_class_value(details.get("year"), 40)
    member.section = clean_class_value(details.get("section"), 40)
    member.class_head = bool(details.get("class_head"))


def _staff_details(member: OrganizationMember) -> dict:
    return {"department": member.department or "", "degree": member.degree or "", "year": member.year or "",
            "section": member.section or "", "class_head": bool(member.class_head)}


def update_staff(admin_id: str, org_id: str, member_id: str, details: dict) -> dict:
    """Owner or admin: change a staff login's department, degree, class."""
    session = db.get_session()
    try:
        _require_admin(session, admin_id, org_id, managers_only=True)
        member = session.get(OrganizationMember, member_id)
        if member is None or member.organization_id != org_id or member.role != "staff":
            raise OrgError(404, "No such staff login.")
        _set_staff_details(member, details)
        session.commit()
        return {"member_id": member.id, **_staff_details(member)}
    finally:
        session.close()


def list_staff(admin_id: str, org_id: str) -> list[dict]:
    """Everyone who can open the organization dashboard."""
    session = db.get_session()
    try:
        _require_admin(session, admin_id, org_id)
        rows = (session.query(OrganizationMember, User).join(User, User.id == OrganizationMember.user_id)
                .filter(OrganizationMember.organization_id == org_id, OrganizationMember.role.in_(STAFF_ROLES))
                .order_by(User.name).all())
        return [{"member_id": m.id, "user_id": u.id, "name": u.name, "email": u.email, "role": m.role,
                 "has_signed_in": u.consent_accepted_at is not None, **_staff_details(m)} for m, u in rows]
    finally:
        session.close()


def _last_active(session, user_ids: list[str]) -> dict[str, datetime]:
    """Each learner's latest activity: an agent call or a chat update."""
    from sqlalchemy import func

    from app.models import Conversation, TokenUsageEvent

    if not user_ids:
        return {}
    latest: dict[str, datetime] = {}
    for model, column in ((TokenUsageEvent, TokenUsageEvent.created_at), (Conversation, Conversation.updated_at)):
        for user_id, when in (session.query(model.user_id, func.max(column)).filter(model.user_id.in_(user_ids))
                              .group_by(model.user_id).all()):
            if when and (user_id not in latest or when > latest[user_id]):
                latest[user_id] = when
    return latest


def members(admin_id: str, org_id: str, read_only: bool = False) -> list[dict]:
    session = db.get_session()
    try:
        viewer = _require_admin(session, admin_id, org_id, read_only=read_only)
        rows = (
            session.query(OrganizationMember, User)
            .join(User, User.id == OrganizationMember.user_id)
            .filter(OrganizationMember.organization_id == org_id)
            .order_by(User.name).all()
        )
        visible = visible_user_ids(session, viewer, org_id)
        if visible is not None:
            # Staff see their own students only.
            rows = [(m, u) for m, u in rows if m.user_id in visible and m.role == "member"]
        codes = {c.id: c for c in session.query(OrgJoinCode).filter_by(organization_id=org_id).all()}
        in_charge = staff_in_charge(session, org_id)
        shared_ids = [m.user_id for m, _ in rows if m.progress_shared_at is not None]
        last_active = _last_active(session, shared_ids)
    finally:
        session.close()
    snapshots = readiness_service.latest_for(shared_ids)
    result = []
    for member, user in rows:
        code = codes.get(member.join_code_id or "")
        entry = {
            "member_id": member.id, "user_id": user.id, "name": user.name, "email": user.email,
            "role": member.role, "external_id": member.external_id,
            "joined_at": member.created_at.isoformat() if member.created_at else None,
            "progress_shared": member.progress_shared_at is not None,
            "has_signed_in": user.consent_accepted_at is not None,
            **_class_of(member),
            "join_code": {"id": code.id, "code": code.code, "label": code.label} if code else None,
            "last_active_at": last_active[user.id].isoformat() if user.id in last_active else None,
            "staff_user_id": in_charge.get(user.id),
        }
        if member.progress_shared_at is not None:
            snapshot = snapshots.get(user.id)
            current = None if snapshot is None else readiness_service.scored(snapshot)
            entry["readiness"] = None if current is None else {
                "overall": current["overall"], "band": current["band"], "band_label": current["band_label"],
                "computed_at": current["computed_at"],
                "areas": readiness_service.area_map(current["areas"]),
            }
            entry["levels"] = {name: data["level"] for name, data in learner_service.get_levels(user.id).items()}
            entry["profile"] = learner_service.get_profile(user.id)
        result.append(entry)
    return result


def summary(admin_id: str, org_id: str) -> dict:
    """Counts for the dashboard header: members by readiness band, and by
    level for each agent (shared members only)."""
    rows = members(admin_id, org_id)
    shared = [r for r in rows if r["progress_shared"]]
    bands: dict[str, int] = {}
    for row in shared:
        band = (row.get("readiness") or {}).get("band", "not_started")
        bands[band] = bands.get(band, 0) + 1
    by_level: dict[str, dict[str, int]] = {
        agent: {level: 0 for level in level_rules.LEVELS} for agent in level_rules.LEVELED_AGENTS
    }
    for row in shared:
        for agent, level in (row.get("levels") or {}).items():
            if agent in by_level and level in by_level[agent]:
                by_level[agent][level] += 1
    scores = [r["readiness"]["overall"] for r in shared if r.get("readiness") and r["readiness"]["overall"] is not None]
    return {
        "members": len(rows), "sharing": len(shared), "signed_in": sum(1 for r in rows if r["has_signed_in"]),
        "average_readiness": round(sum(scores) / len(scores), 1) if scores else None,
        "bands": bands, "levels": by_level,
        "band_labels": readiness_service.BAND_LABELS, "level_labels": level_rules.LEVEL_LABELS,
        "agent_labels": level_rules.LEVELED_AGENTS,
    }


def update_member(admin_id: str, org_id: str, member_id: str, role: str | None, external_id: str | None,
                  class_fields: dict | None = None) -> None:
    from app.organizations import classes

    session = db.get_session()
    try:
        admin = _require_admin(session, admin_id, org_id, managers_only=role is not None)
        member = _member_in_org(session, org_id, member_id)
        if admin.role == "staff" and member.role != "member":
            raise OrgError(403, "Staff can change students only.")
        _require_visible(session, admin, org_id, member)
        if class_fields:
            for field, limit in (("department", 120), ("year", 40), ("section", 40)):
                if field in class_fields:
                    setattr(member, field, clean_class_value(class_fields[field], limit))
            classes.remember_options(session, org_id, _class_of(member))
        if role is not None:
            if role not in ROLES:
                raise OrgError(400, f"Role must be one of: {', '.join(ROLES)}.")
            if admin.role != "owner":
                raise OrgError(403, "Only an owner can change roles.")
            if member.role == "owner" and role != "owner":
                owners = session.query(OrganizationMember).filter_by(organization_id=org_id, role="owner").count()
                if owners <= 1:
                    raise OrgError(409, "An organization needs at least one owner.")
            member.role = role
        if external_id is not None:
            member.external_id = external_id.strip()[:64] or None
        user_id = member.user_id
        session.commit()
    finally:
        session.close()
    if role is not None:
        coins.grant(org_id, user_id, role)      # e.g. a student made staff gets the staff coins


def remove_member(admin_id: str, org_id: str, member_id: str) -> None:
    """Takes the learner out of the organization; their account stays."""
    session = db.get_session()
    try:
        _require_admin(session, admin_id, org_id, managers_only=True)
        member = _member_in_org(session, org_id, member_id)
        if member.role == "owner":
            raise OrgError(409, "Change this owner's role before removing them.")
        removed_user_id = member.user_id
        session.delete(member)
        session.commit()
    finally:
        session.close()
    from app.organizations import licences

    licences.clear(removed_user_id)


def shared_member_user_id(admin_id: str, org_id: str, member_id: str) -> str:
    """The member's user id, only if they share their progress with the org."""
    session = db.get_session()
    try:
        viewer = _require_admin(session, admin_id, org_id)
        member = _member_in_org(session, org_id, member_id)
        _require_visible(session, viewer, org_id, member)
        if member.progress_shared_at is None:
            raise OrgError(403, "This member has not agreed to share their progress.")
        return member.user_id
    finally:
        session.close()


def rotate_join_code(admin_id: str, org_id: str) -> dict:
    session = db.get_session()
    try:
        admin = _require_admin(session, admin_id, org_id)
        if admin.role != "owner":
            raise OrgError(403, "Only an owner can change the join code.")
        org = session.get(Organization, org_id)
        org.join_code = unique_join_code(session)
        session.commit()
    finally:
        session.close()
    return my_organization(admin_id)


def list_all() -> list[dict]:
    """Every organization with its owners, for the platform admin."""
    from app.organizations import licences

    session = db.get_session()
    try:
        result = []
        for org in session.query(Organization).filter(Organization.status != DELETED).order_by(Organization.name).all():
            owners = (session.query(User.name, User.email).join(OrganizationMember, OrganizationMember.user_id == User.id)
                      .filter(OrganizationMember.organization_id == org.id, OrganizationMember.role.in_(ADMIN_ROLES)).all())
            codes = session.query(OrgJoinCode).filter_by(organization_id=org.id, active=True).count()
            licence, state = licences.current(session, org.id)
            result.append({**_org_dict(org, _count(session, org.id)), "active_codes": codes,
                           "calls_per_minute": org.calls_per_minute or 0, "parent_id": org.parent_id, "slug": org.slug,
                           "licence": {"state": state, "seats": licence.seats if licence else None,
                                       "ends_at": licence.ends_at.isoformat() if licence and licence.ends_at else None,
                                       "students": licences.students(session, org.id)},
                           "admins": [{"name": name, "email": email} for name, email in owners]})
        return result
    finally:
        session.close()


def export_data(user_id: str) -> dict | None:
    data = my_organization(user_id)
    if data is None:
        return None
    data["organization"].pop("join_code", None)
    return data


def purge(user_id: str) -> None:
    from app.models import OrgAccessLog, OrgAssistantMessage

    session = db.get_session()
    try:
        session.query(OrgAccessLog).filter_by(subject_user_id=user_id).delete()
        session.query(OrgAssistantMessage).filter_by(user_id=user_id).delete()
        session.query(OrganizationMember).filter_by(user_id=user_id).delete()
        session.commit()
    finally:
        session.close()


def staff_in_charge(session, org_id: str) -> dict[str, str]:
    """student user id -> the staff user id who looks after them: the staff
    member whose list has their email, else whose join code they used."""
    from app.models import OrgRosterEntry

    staff_ids = {m.user_id for m in session.query(OrganizationMember).filter_by(organization_id=org_id, role="staff").all()}
    if not staff_ids:
        return {}
    result: dict[str, str] = {}
    code_owner = {c.id: c.created_by for c in session.query(OrgJoinCode).filter_by(organization_id=org_id).all()
                  if c.created_by in staff_ids}
    students = (session.query(OrganizationMember, User).join(User, User.id == OrganizationMember.user_id)
                .filter(OrganizationMember.organization_id == org_id, OrganizationMember.role == "member").all())
    listed = {e.email: e.uploaded_by for e in session.query(OrgRosterEntry).filter_by(organization_id=org_id).all()
              if e.uploaded_by in staff_ids}
    for member, user in students:
        owner = listed.get((user.email or "").lower()) or code_owner.get(member.join_code_id or "")
        if owner:
            result[member.user_id] = owner
    return result


def assign_staff(admin_id: str, org_id: str, member_id: str, staff_member_id: str | None) -> dict:
    """Owner or admin: put a student under a staff member (or under none),
    e.g. one who joined with the organization's general code. It puts the
    student's email on that staff member's list."""
    from app.models import OrgRosterEntry

    session = db.get_session()
    try:
        _require_admin(session, admin_id, org_id, managers_only=True)
        student = _member_in_org(session, org_id, member_id)
        if student.role != "member":
            raise OrgError(400, "Only students are put under a staff member.")
        user = session.get(User, student.user_id)
        email = (user.email or "").lower()
        staff_user_id = None
        if staff_member_id:
            staff = _member_in_org(session, org_id, staff_member_id)
            if staff.role != "staff":
                raise OrgError(400, "Choose a staff login.")
            staff_user_id = staff.user_id
        entry = session.query(OrgRosterEntry).filter_by(organization_id=org_id, email=email).first()
        if entry is None and staff_user_id:
            session.add(OrgRosterEntry(organization_id=org_id, email=email, name=user.name or "", mobile=user.mobile or "",
                                       uploaded_by=staff_user_id))
        elif entry is not None:
            entry.uploaded_by = staff_user_id
        if staff_user_id is None:
            # Not under a staff member's join code either.
            code = session.get(OrgJoinCode, student.join_code_id) if student.join_code_id else None
            if code is not None and session.query(OrganizationMember).filter_by(
                    organization_id=org_id, user_id=code.created_by, role="staff").first() is not None:
                student.join_code_id = None
        session.commit()
        return {"staff_member_id": staff_member_id}
    finally:
        session.close()
