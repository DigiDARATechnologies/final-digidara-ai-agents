"""A college's own address, look and ways in.

- slug: <slug>.skilldara.com and skilldara.com/c/<slug> show the college's
  branded login page (public_page: name, logo, colour, welcome line only).
- email_domains: a student whose verified email is on one of them, and on
  one of the college's staff student lists, joins in one click without a
  join code. An email the staff did not add cannot join this way. Joining is still the
  student's own act on a screen that says what the college will see
  (organizations/service.py: joining is consent), never automatic.
- enabled_agents: the agents this college's students may use (None: all);
  the gateway refuses the others.
"""
from __future__ import annotations

import base64
import binascii
import re
from datetime import datetime

from app import db
from app.learner.levels import LEVELED_AGENTS
from app.models import Organization, OrganizationMember, OrgLogo, User
from app.organizations.service import (
    OrgError, _count, _membership, _require_admin, is_full, my_organization, no_student_seat, SEATS_FULL,
)

AGENTS = tuple(LEVELED_AGENTS)
SLUG = re.compile(r"^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$")
# Addresses SkillDARA uses itself, or that would confuse people.
RESERVED_SLUGS = frozenset({
    "www", "api", "app", "admin", "staging", "stage", "dev", "test", "mail", "email", "smtp", "ftp", "cdn", "static",
    "assets", "auth", "login", "signup", "help", "support", "billing", "pay", "status", "docs", "blog", "skilldara",
    "digidara", "platform", "dashboard", "c",
})
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
# The fonts a college can choose for its page (the frontend serves each: src/lib/collegeFonts.ts).
FONTS = ("jakarta", "inter", "poppins", "roboto", "montserrat", "open-sans", "lora")
DOMAIN = re.compile(r"^(?=.{4,120}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$")
# Domains anyone can sign up on: never a college's own.
PUBLIC_DOMAINS = frozenset({
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "outlook.com", "hotmail.com", "live.com", "icloud.com",
    "rediffmail.com", "protonmail.com", "proton.me", "aol.com", "zoho.com", "yandex.com", "mail.com",
})
MAX_DOMAINS = 10
_LOGO = re.compile(r"^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$")
_MAGIC = {"jpeg": b"\xff\xd8\xff", "png": b"\x89PNG\r\n\x1a\n", "webp": b"RIFF"}
MAX_LOGO_BYTES = 200_000


def clean_slug(value: str) -> str:
    slug = (value or "").strip().lower()
    if not SLUG.match(slug):
        raise OrgError(400, "The address must be 3 to 40 letters, numbers or hyphens, e.g. abc-college.")
    if slug in RESERVED_SLUGS:
        raise OrgError(400, "That address is reserved. Choose another.")
    return slug


def clean_domains(values: list[str] | None) -> list[str]:
    domains: list[str] = []
    for value in values or []:
        domain = str(value or "").strip().lower().lstrip("@")
        if not domain:
            continue
        if not DOMAIN.match(domain):
            raise OrgError(400, f"{domain} is not an email domain, e.g. abccollege.edu.in.")
        if domain in PUBLIC_DOMAINS:
            raise OrgError(400, f"{domain} is a public email service; only the college's own domain can be used.")
        if domain not in domains:
            domains.append(domain)
    if len(domains) > MAX_DOMAINS:
        raise OrgError(400, f"Add at most {MAX_DOMAINS} email domains.")
    return domains


# Accessibility on the college subdomain (src/lib/accessibility.ts applies it):
# each key's allowed values, the first being the default.
A11Y_CHOICES = {
    "scale": ("1", "1.5", "2", "2.5"),
    "line_height": ("normal", "spacious", "double"),
    "letter_spacing": ("normal", "wide", "extra_wide"),
    "contrast": ("none", "invert", "grayscale", "low_saturation", "high_saturation", "dark", "white"),
    "colors": ("standard", "yellow_on_black", "black_on_yellow", "cyan_on_dark", "blue_on_white", "custom"),
    "cursor": ("default", "large", "huge"),
}
A11Y_SWITCHES = ("big_targets", "highlight_links", "highlight_titles", "hide_images", "dyslexia_font", "reading_ruler")
A11Y_CUSTOM = ("text", "background", "accent")


def clean_accessibility(value: dict | None) -> dict | None:
    """The settings, checked; None when everything is the default."""
    if not value:
        return None
    if not isinstance(value, dict):
        raise OrgError(400, "Accessibility settings must be an object.")
    unknown = set(value) - set(A11Y_CHOICES) - set(A11Y_SWITCHES) - {"custom_colors"}
    if unknown:
        raise OrgError(400, f"Unknown accessibility setting: {sorted(unknown)[0]}.")
    cleaned: dict = {}
    for key, allowed in A11Y_CHOICES.items():
        chosen = str(value.get(key, allowed[0]))
        if chosen not in allowed:
            raise OrgError(400, f"Choose {key.replace('_', ' ')} from: {', '.join(allowed)}.")
        if chosen != allowed[0]:
            cleaned[key] = chosen
    for key in A11Y_SWITCHES:
        if value.get(key):
            cleaned[key] = True
    if cleaned.get("colors") == "custom":
        custom = value.get("custom_colors") or {}
        if not isinstance(custom, dict) or any(not COLOR.match(str(custom.get(k, ""))) for k in A11Y_CUSTOM):
            raise OrgError(400, "Custom colours need text, background and accent as #RRGGBB.")
        cleaned["custom_colors"] = {k: str(custom[k]).lower() for k in A11Y_CUSTOM}
    return cleaned or None


def clean_agents(values: list[str] | None) -> list[str] | None:
    """None (every agent) when all are chosen, so a new agent is on by default."""
    if values is None:
        return None
    chosen = [name for name in AGENTS if name in set(values)]
    unknown = set(values) - set(AGENTS)
    if unknown:
        raise OrgError(400, f"Unknown agent: {sorted(unknown)[0]}.")
    if not chosen:
        raise OrgError(400, "Leave at least one agent on.")
    return None if len(chosen) == len(AGENTS) else chosen


def _check_logo(data_url: str) -> str:
    match = _LOGO.match(data_url or "")
    if not match:
        raise OrgError(400, "Send the logo as a JPEG, PNG or WebP picture.")
    try:
        raw = base64.b64decode(match.group(2), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise OrgError(400, "That picture could not be read.") from exc
    if len(raw) > MAX_LOGO_BYTES:
        raise OrgError(400, "The logo must be under 200 KB.")
    if not raw.startswith(_MAGIC[match.group(1)]):
        raise OrgError(400, "That file is not the picture it says it is.")
    return data_url


def _view(session, org: Organization) -> dict:
    return {
        "slug": org.slug, "brand_color": org.brand_color, "font_family": org.font_family, "welcome_text": org.welcome_text,
        "email_domains": list(org.email_domains or []), "enabled_agents": org.enabled_agents,
        "accessibility": org.accessibility,
        "all_agents": [{"id": name, "name": label} for name, label in LEVELED_AGENTS.items()],
        "has_logo": session.get(OrgLogo, org.id) is not None,
    }


def get(user_id: str, org_id: str) -> dict:
    """The college's settings, for its owner, admins and staff."""
    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id)
        return _view(session, session.get(Organization, org_id))
    finally:
        session.close()


def update(user_id: str, org_id: str, fields: dict) -> dict:
    """Owner or admin (or the platform admin): change any of slug, colour,
    welcome line, logo ("" removes it), email domains, agents. A key that is
    absent from `fields` is left as it is."""
    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id, managers_only=True)
        org = session.get(Organization, org_id)
        if "slug" in fields:
            slug = clean_slug(fields["slug"]) if fields["slug"] else None
            if slug and session.query(Organization.id).filter(Organization.slug == slug, Organization.id != org_id).first():
                raise OrgError(409, "Another college already uses that address.")
            org.slug = slug
        if "brand_color" in fields:
            color = (fields["brand_color"] or "").strip()
            if color and not COLOR.match(color):
                raise OrgError(400, "Choose the colour as #RRGGBB.")
            org.brand_color = color.lower() or None
        if "font_family" in fields:
            font = (fields["font_family"] or "").strip().lower()
            if font and font not in FONTS:
                raise OrgError(400, "Choose one of the listed fonts.")
            org.font_family = font or None
        if "welcome_text" in fields:
            org.welcome_text = " ".join(str(fields["welcome_text"] or "").split())[:200] or None
        if "email_domains" in fields:
            org.email_domains = clean_domains(fields["email_domains"]) or None
        if "enabled_agents" in fields:
            org.enabled_agents = clean_agents(fields["enabled_agents"])
        if "accessibility" in fields:
            org.accessibility = clean_accessibility(fields["accessibility"])
        if "logo" in fields:
            logo = session.get(OrgLogo, org_id)
            if fields["logo"]:
                image = _check_logo(fields["logo"])
                if logo is None:
                    session.add(OrgLogo(organization_id=org_id, image=image))
                else:
                    logo.image, logo.updated_at = image, datetime.utcnow()
            elif logo is not None:
                session.delete(logo)
        session.commit()
        return _view(session, org)
    finally:
        session.close()


def _by_slug(session, slug: str) -> Organization | None:
    org = session.query(Organization).filter_by(slug=(slug or "").strip().lower()).first()
    return org if org is not None and (org.status or "active") == "active" else None


def public_page(slug: str) -> dict:
    """What a college's login page shows anyone: never members, codes or settings."""
    session = db.get_session()
    try:
        org = _by_slug(session, slug)
        if org is None:
            raise OrgError(404, "No college uses this address.")
        return {
            "slug": org.slug, "name": org.name, "kind": org.kind, "brand_color": org.brand_color,
            "font_family": org.font_family, "accessibility": org.accessibility,
            "welcome_text": org.welcome_text, "has_logo": session.get(OrgLogo, org.id) is not None,
            # Only whether email joining is on, so the page can say so; not the domains.
            "email_join": bool(org.email_domains),
        }
    finally:
        session.close()


def public_logo(slug: str) -> tuple[bytes, str] | None:
    session = db.get_session()
    try:
        org = _by_slug(session, slug)
        logo = session.get(OrgLogo, org.id) if org else None
        if logo is None:
            return None
        match = _LOGO.match(logo.image)
        if not match:
            return None
        return base64.b64decode(match.group(2)), f"image/{match.group(1)}"
    finally:
        session.close()


def _email_domain(user: User) -> str:
    return (user.email or "").rsplit("@", 1)[-1].strip().lower()


def _email_verified(user: User) -> bool:
    """The address is proven: a Google account, or a code sent to it was entered."""
    return bool(user.google_id) or bool(user.email_verified)


def _may_join_by_email(session, org: Organization, user: User | None) -> bool:
    """A verified email on the college's domain that its staff also added to a
    student list (any list in the college)."""
    from app.organizations import roster

    return (user is not None and _email_verified(user) and _email_domain(user) in (org.email_domains or [])
            and roster.is_listed(session, org.id, user))


def offer(user_id: str, slug: str) -> dict:
    """For a signed-in learner on a college's page: can they join it in one
    click (their verified email is on the college's domain), do they need a
    join code, or is their email on no staff list yet (not_listed)? Says
    nothing about the college's members or domains."""
    from app.organizations import roster

    session = db.get_session()
    try:
        org = _by_slug(session, slug)
        if org is None:
            raise OrgError(404, "No college uses this address.")
        user = session.get(User, user_id)
        member = _membership(session, user_id)
        if member is not None:
            state = "member" if member.organization_id == org.id else "other_organization"
        elif _may_join_by_email(session, org, user):
            state = "full" if is_full(org, _count(session, org.id)) or no_student_seat(session, org) else "email"
        elif user is None or not roster.is_listed(session, org.id, user):
            # On no staff list (or the email is not verified): no join code can let them in.
            state = "not_listed"
        else:
            state = "code"
        return {"organization_id": org.id, "name": org.name, "slug": org.slug, "state": state,
                "email": user.email if user is not None else None,
                "email_verified": bool(user is not None and _email_verified(user))}
    finally:
        session.close()


def join_by_email(user_id: str, slug: str) -> dict:
    """The learner joins with their verified college email: no code, no
    approval. Their own click on a screen that says what the college will
    see is the consent (recorded in progress_shared_at, as for codes)."""
    from app.organizations import coins

    session = db.get_session()
    try:
        org = _by_slug(session, slug)
        if org is None:
            raise OrgError(404, "No college uses this address.")
        if _membership(session, user_id) is not None:
            raise OrgError(409, "You already belong to an organization.")
        user = session.get(User, user_id)
        if user is None or not _email_verified(user) or _email_domain(user) not in (org.email_domains or []):
            raise OrgError(403, "Your email is not on this college's domain. Ask your college for a join code.")
        if not _may_join_by_email(session, org, user):
            raise OrgError(403, f"{user.email} is not on {org.name}'s student list. Ask your staff to add your email.")
        if is_full(org, _count(session, org.id)):
            raise OrgError(409, "This organization has reached its member limit.")
        if no_student_seat(session, org):
            raise OrgError(409, SEATS_FULL)
        session.add(OrganizationMember(organization_id=org.id, user_id=user_id, role="member",
                                       progress_shared_at=datetime.utcnow()))
        org_id = org.id
        session.commit()
    finally:
        session.close()
    coins.grant(org_id, user_id, "member")
    return my_organization(user_id)


def agent_allowed(enabled_agents: list | None, agent_name: str) -> bool:
    """A college's agent setting: None (all), or the agents it chose. Agents
    that are not learner agents (none today) are never blocked."""
    return enabled_agents is None or agent_name not in AGENTS or agent_name in enabled_agents
