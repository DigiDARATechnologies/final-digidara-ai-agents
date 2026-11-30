"""Reports for a college's management, a university's view of its colleges,
and a college's full data export.

- report(): readiness by department and year, readiness bands, the skill
  areas and gaps that most need work, this month's usage and college coins,
  and the licence. Also as a PDF (report_pdf) for management meetings.
- colleges(): a university (a parent organization) sees each of its colleges
  in totals only -- never a student's name: students agreed to share with
  their college, not with the university above it.
- export_zip(): the college owner or an admin downloads everything the
  college holds (members, levels, readiness, licences, and chats of students
  who share). Every export is written to the access log.
"""
from __future__ import annotations

import csv
import io
import json
import zipfile
from collections import Counter
from datetime import datetime

from sqlalchemy import func

from app import db
from app.learner import levels as level_rules
from app.models import (
    Conversation, ConversationMessage, Organization, OrgAccessLog, OrgLicence, TokenUsageEvent,
)
from app.organizations import insights, licences
from app.organizations import service as org_service
from app.organizations.coins import TOKENS_PER_COIN
from app.organizations.service import OrgError, _require_admin
from app.readiness import service as readiness_service

TOP_GAPS = 8
MAX_EXPORT_MESSAGES = 200_000


def _month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _usage_this_month(session, org_id: str, now: datetime) -> dict:
    rows = (session.query(TokenUsageEvent.agent_name, func.sum(TokenUsageEvent.tokens), func.count(TokenUsageEvent.id))
            .filter(TokenUsageEvent.organization_id == org_id, TokenUsageEvent.created_at >= _month_start(now))
            .group_by(TokenUsageEvent.agent_name).all())
    by_agent = sorted(({"agent": name or "other", "label": level_rules.LEVELED_AGENTS.get(name or "", name or "Other"),
                        "calls": int(calls), "coins": round(int(tokens or 0) / TOKENS_PER_COIN, 1)}
                       for name, tokens, calls in rows), key=lambda r: -r["calls"])
    return {"since": _month_start(now).date().isoformat(), "calls": sum(r["calls"] for r in by_agent),
            "coins": round(sum(r["coins"] for r in by_agent), 1), "by_agent": by_agent}


def _skill_needs(shared_user_ids: list[str]) -> dict:
    """The agent areas with the lowest average score, and the gaps named most."""
    scores: dict[str, list[float]] = {}
    gaps: Counter = Counter()
    for snapshot in readiness_service.latest_for(shared_user_ids).values():
        current = readiness_service.scored(snapshot)
        if current is None:
            continue
        for area in current.get("areas") or []:
            name = area.get("agent_name")
            if name and area.get("score") is not None:
                scores.setdefault(name, []).append(float(area["score"]))
            gaps.update(str(gap).strip() for gap in area.get("gaps") or [] if str(gap).strip())
    areas = sorted(({"agent": name, "label": level_rules.LEVELED_AGENTS.get(name, name), "learners": len(values),
                     "average": round(sum(values) / len(values), 1)} for name, values in scores.items()),
                   key=lambda a: a["average"])
    return {"weakest_areas": areas[:5], "top_gaps": [{"gap": gap, "learners": count} for gap, count in gaps.most_common(TOP_GAPS)]}


def report(user_id: str, org_id: str, read_only: bool = False) -> dict:
    """The management report for one college (owner, admins, staff)."""
    data = insights.analytics(user_id, org_id, {}, read_only=read_only)
    rows = org_service.members(user_id, org_id, read_only=read_only)
    shared_ids = [r["user_id"] for r in rows if r["progress_shared"] and r["role"] == "member"]
    now = datetime.utcnow()
    session = db.get_session()
    try:
        org = session.get(Organization, org_id)
        usage = _usage_this_month(session, org_id, now)
        licence = licences.view(session, org)
    finally:
        session.close()
    return {
        "organization": {"id": org.id, "name": org.name, "kind": org.kind},
        "generated_at": now.isoformat(),
        "totals": data["totals"], "bands": data["bands"], "band_labels": data["band_labels"],
        "by_department": data["breakdown"].get("department", []), "by_year": data["breakdown"].get("year", []),
        **_skill_needs(shared_ids),
        "usage_month": usage,
        "licence": {"state": licence["state"], "seats": licence["seats"], "students": licence["students"],
                    "valid_until": licence["valid_until"]},
    }


def colleges(user_id: str, org_id: str) -> dict:
    """A university's colleges, in totals only (owner or admins of the
    university, or the platform admin)."""
    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id, managers_only=True)
        parent = session.get(Organization, org_id)
        children = (session.query(Organization).filter(Organization.parent_id == org_id, Organization.status != "deleted")
                    .order_by(Organization.name).all())
        child_ids = [(c.id, c.name, c.status) for c in children]
    finally:
        session.close()
    result = []
    for child_id, name, status in child_ids:
        data = report(user_id, child_id, read_only=True)
        result.append({
            "id": child_id, "name": name, "status": status, "totals": data["totals"], "bands": data["bands"],
            "weakest_areas": data["weakest_areas"][:3], "usage_month": {k: data["usage_month"][k] for k in ("calls", "coins")},
            "licence": data["licence"],
        })
    return {"organization": {"id": parent.id, "name": parent.name}, "colleges": result,
            "band_labels": readiness_service.BAND_LABELS}


def report_pdf(user_id: str, org_id: str) -> tuple[bytes, str]:
    """The report as a PDF: (bytes, file name)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    data = report(user_id, org_id)
    styles = getSampleStyleSheet()
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=f"{data['organization']['name']} - SkillDARA report")
    story = []

    def heading(text: str) -> None:
        story.extend([Spacer(1, 6 * mm), Paragraph(text, styles["Heading2"])])

    def table(rows: list[list], widths: list[float] | None = None) -> None:
        cells = [[Paragraph(str(cell), styles["BodyText"]) for cell in row] for row in rows]
        grid = Table(cells, colWidths=widths, repeatRows=1)
        grid.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2fb")), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#c9d2e3")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        story.append(grid)

    def avg(value) -> str:
        return "-" if value is None else f"{value}"

    totals = data["totals"]
    story.append(Paragraph(f"{data['organization']['name']}: placement readiness report", styles["Title"]))
    story.append(Paragraph(f"SkillDARA · {datetime.utcnow().strftime('%d %b %Y')}", styles["Normal"]))
    heading("At a glance")
    table([["Students", "Sharing progress", "Active in 7 days", "Inactive 14+ days", "Average readiness"],
           [totals["learners"], totals["sharing"], totals["active_7d"], totals["inactive_14d"], avg(totals["average_readiness"])]])
    if data["bands"]:
        heading("Readiness bands")
        table([["Band", "Students"]] + [[data["band_labels"].get(band, band), count] for band, count in data["bands"].items()])
    for title, key in (("By department", "by_department"), ("By year", "by_year")):
        if data[key]:
            heading(title)
            table([["Group", "Students", "Average readiness"]] + [[g["name"], g["learners"], avg(g["average_readiness"])] for g in data[key]])
    if data["weakest_areas"]:
        heading("Areas that most need work")
        table([["Area", "Average score", "Students"]] + [[a["label"], a["average"], a["learners"]] for a in data["weakest_areas"]])
    if data["top_gaps"]:
        heading("Skill gaps named most often")
        table([["Gap", "Students"]] + [[g["gap"], g["learners"]] for g in data["top_gaps"]])
    usage = data["usage_month"]
    heading(f"Use this month (since {usage['since']})")
    table([["Agent", "Requests", "Coins"]] + [[u["label"], u["calls"], u["coins"]] for u in usage["by_agent"]]
          + [["Total", usage["calls"], usage["coins"]]])
    lic = data["licence"]
    heading("Seat licence")
    story.append(Paragraph(
        "No seat licence." if lic["state"] == "none" else
        f"{lic['state'].capitalize()}: {lic['students']} of {lic['seats'] or '-'} seats used; valid until {(lic['valid_until'] or '-')[:10]}.",
        styles["BodyText"]))
    doc.build(story)
    name = "".join(ch if ch.isalnum() else "-" for ch in data["organization"]["name"]).strip("-")[:60] or "college"
    return buffer.getvalue(), f"{name}-skilldara-report-{datetime.utcnow():%Y-%m}.pdf"


def _csv(rows: list[dict], fields: list[str]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def export_zip(user_id: str, org_id: str) -> tuple[bytes, str]:
    """Everything the college holds, as a zip (owner or admins). Chats only
    of students who share; every export is written to the access log."""
    rows = org_service.members(user_id, org_id)
    session = db.get_session()
    try:
        _require_admin(session, user_id, org_id, managers_only=True)
        org = session.get(Organization, org_id)
        lic_rows = [licences._licence_dict(lic) for lic in session.query(OrgLicence).filter_by(organization_id=org_id)
                    .order_by(OrgLicence.created_at).all()]
        shared = {r["user_id"]: r for r in rows if r["progress_shared"] and r["role"] == "member"}
        chats: list[dict] = []
        if shared:
            conversations = (session.query(Conversation).filter(Conversation.user_id.in_(list(shared)), Conversation.deleted_at.is_(None))
                             .order_by(Conversation.user_id, Conversation.created_at).all())
            messages: dict[tuple[str, str], list[dict]] = {}
            count = 0
            for m in (session.query(ConversationMessage).filter(ConversationMessage.user_id.in_(list(shared)))
                      .order_by(ConversationMessage.user_id, ConversationMessage.conversation_id, ConversationMessage.position)
                      .yield_per(2000)):
                count += 1
                if count > MAX_EXPORT_MESSAGES:
                    break
                messages.setdefault((m.user_id, m.conversation_id), []).append(
                    {"role": m.role, "content": m.content, "created_at": m.created_at.isoformat() if m.created_at else None})
            for c in conversations:
                chats.append({"student": shared[c.user_id]["email"], "agent": c.agent_id, "title": c.title,
                              "created_at": c.created_at.isoformat() if c.created_at else None,
                              "messages": messages.get((c.user_id, c.id), [])})
        session.add(OrgAccessLog(organization_id=org_id, viewer_id=user_id, subject_user_id="", action="export",
                                 target=f"Full data export: {len(rows)} members, {len(chats)} chats"))
        session.commit()
        org_name = org.name
    finally:
        session.close()

    member_rows = [{
        "name": r["name"], "email": r["email"], "role": r["role"], "external_id": r.get("external_id") or "",
        "department": r.get("department") or "", "year": r.get("year") or "", "section": r.get("section") or "",
        "joined_at": r.get("joined_at") or "", "shares_progress": "yes" if r["progress_shared"] else "no",
        "readiness": (r.get("readiness") or {}).get("overall", ""), "band": (r.get("readiness") or {}).get("band_label", ""),
        "last_active_at": r.get("last_active_at") or "",
    } for r in rows]
    level_rows = [{"email": r["email"], **(r.get("levels") or {})} for r in shared.values()]
    area_rows = [{"email": r["email"], "agent": agent, "score": area.get("score"), "level": area.get("level")}
                 for r in shared.values() for agent, area in ((r.get("readiness") or {}).get("areas") or {}).items()]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("README.txt", (
            f"{org_name}: SkillDARA data export, {datetime.utcnow():%d %b %Y %H:%M} UTC.\n"
            "members.csv: everyone in the college. levels.csv and readiness_areas.csv: students who share their progress.\n"
            "chats.json: chats of students who share their progress. licences.csv: seat licences.\n"))
        archive.writestr("members.csv", _csv(member_rows, list(member_rows[0]) if member_rows else ["name", "email"]))
        archive.writestr("levels.csv", _csv(level_rows, ["email", *level_rules.LEVELED_AGENTS]))
        archive.writestr("readiness_areas.csv", _csv(area_rows, ["email", "agent", "score", "level"]))
        archive.writestr("licences.csv", _csv(lic_rows, ["seats", "months", "coins_per_seat", "seat_price", "subtotal", "gst", "total",
                                                         "starts_at", "ends_at", "paid_online", "reference", "created_at"]))
        archive.writestr("chats.json", json.dumps(chats, ensure_ascii=False, indent=1))
    name = "".join(ch if ch.isalnum() else "-" for ch in org_name).strip("-")[:60] or "college"
    return buffer.getvalue(), f"{name}-skilldara-export-{datetime.utcnow():%Y-%m-%d}.zip"


def check_parent(session, child: Organization, parent_id: str | None) -> str | None:
    """Platform admin: put a college under a university (one level only), or
    take it out (None or "")."""
    if not parent_id:
        return None
    parent = session.get(Organization, parent_id)
    if parent is None or parent.status == "deleted":
        raise OrgError(404, "No such university.")
    if parent.id == child.id:
        raise OrgError(400, "A college cannot be its own university.")
    if parent.parent_id:
        raise OrgError(400, "That organization is itself under a university; choose the university.")
    if session.query(Organization.id).filter(Organization.parent_id == child.id).first() is not None:
        raise OrgError(400, "This organization has colleges under it, so it cannot go under another.")
    return parent.id
