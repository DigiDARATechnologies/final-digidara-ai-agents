"""A student's mock interview, for the organization's owner, admins or the
staff member who looks after them: every question with the student's answer,
the verdict, why, and the ideal answer, plus the overall feedback -- on screen
and as a PDF with the proctoring summary.

The mock interview agent keeps the answers; the platform asks it for them on
the student's behalf (the free `history_detail` action, which only answers for
the student's own interview). Access is checked and logged by
service.session_detail first, as for every proctoring report.
"""
from __future__ import annotations

import io
import json
from datetime import datetime

from app import db
from app.a2a import client as a2a_client
from app.models import ProctorSession, User
from app.proctoring import service
from app.proctoring.service import ProctorError

AGENT = "mock_interview_agent"
CALLER = "organization-proctoring"


def _target(admin_id: str, org_id: str, session_id: str) -> tuple[dict, User, str]:
    """The proctoring summary (access checked and logged), the student and the interview id."""
    detail = service.session_detail(admin_id, org_id, session_id)
    session = db.get_session()
    try:
        ps = session.get(ProctorSession, session_id)
        if ps is None or ps.agent_name != AGENT:
            raise ProctorError(404, "This sitting is not a mock interview.")
        if not (ps.ref or "").isdigit():
            raise ProctorError(409, "This interview has not started yet, so there are no answers to show.")
        student = session.get(User, ps.user_id)
        if student is None:
            raise ProctorError(404, "This student's account no longer exists.")
        session.refresh(student)
        session.expunge(student)
        return detail, student, ps.ref
    finally:
        session.close()


def _list(value) -> list[str]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return [value] if value.strip() else []
    return [str(item) for item in value] if isinstance(value, list) else []


def _clean(data: dict) -> dict:
    interview = data.get("interview") or {}
    questions = []
    for number, row in enumerate(data.get("qa") or [], start=1):
        questions.append({
            "number": number, "question": row.get("question") or "", "answer": row.get("answer") or "",
            "verdict": row.get("verdict") or "", "reason": row.get("verdict_reason") or "",
            "ideal_answer": row.get("ideal_answer") or "", "timed_out": bool(row.get("timed_out")),
            "followup": bool(row.get("is_followup")), "time_taken": row.get("time_taken_sec"),
        })
    return {
        "status": interview.get("status") or "", "round_type": interview.get("round_type") or "",
        "role": interview.get("role_name") or interview.get("subject") or "",
        "overall_score": interview.get("overall_score"), "feedback": interview.get("feedback") or "",
        "strengths": _list(interview.get("strengths")), "weaknesses": _list(interview.get("weaknesses")),
        "total_marks": data.get("total_marks"), "max_marks": data.get("max_marks"), "questions": questions,
    }


async def _fetch(admin_id: str, org_id: str, session_id: str) -> tuple[dict, dict]:
    """(proctoring detail, interview result); the access is logged once."""
    detail, student, interview_id = _target(admin_id, org_id, session_id)
    reply = await a2a_client.send(AGENT, "history_detail", {"interview_id": int(interview_id)}, student, CALLER)
    if reply.state != "completed" or not isinstance(reply.data, dict):
        raise ProctorError(503, reply.error or "The mock interview service did not answer. Please try again in a minute.")
    return detail, {**_clean(reply.data), "learner": detail["name"], "email": detail["email"]}


async def result(admin_id: str, org_id: str, session_id: str) -> dict:
    return (await _fetch(admin_id, org_id, session_id))[1]


def _verdict(text: str) -> str:
    return {"correct": "Correct", "partially_correct": "Partly correct", "incorrect": "Incorrect", "wrong": "Incorrect"}.get(
        (text or "").lower(), (text or "-").replace("_", " ").capitalize())


async def pdf(admin_id: str, org_id: str, session_id: str) -> tuple[bytes, str]:
    """The interview and its proctoring as a PDF: (bytes, file name)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    from xml.sax.saxutils import escape

    detail, data = await _fetch(admin_id, org_id, session_id)
    styles = getSampleStyleSheet()
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"Mock interview - {data['learner']}")
    story = []

    def para(text: str, style: str = "BodyText") -> Paragraph:
        return Paragraph(escape(str(text)).replace("\n", "<br/>"), styles[style])

    def table(rows: list[list], widths: list[float] | None = None) -> None:
        grid = Table([[cell if isinstance(cell, Paragraph) else para(cell) for cell in row] for row in rows], colWidths=widths, repeatRows=1)
        grid.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2fb")), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#c9d2e3")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        story.append(grid)

    score = f"{data['total_marks']} / {data['max_marks']}" if data.get("max_marks") else "-"
    story.append(para(f"Mock interview report: {data['learner']}", "Title"))
    story.append(para(f"{data['email']} · {data['role'] or data['round_type'] or 'Mock interview'} · started "
                      f"{(detail.get('started_at') or '')[:16].replace('T', ' ')} UTC", "Normal"))
    story.append(Spacer(1, 5 * mm))
    table([["Score", "Overall (out of 10)", "Integrity", "Warnings", "Status"],
           [score, data.get("overall_score") if data.get("overall_score") is not None else "-", f"{detail['integrity']} / 100",
            f"{detail['warnings']} of {detail['settings'].get('max_warnings', '-')}", detail["status"]]])
    if data["feedback"]:
        story.extend([Spacer(1, 5 * mm), para("Feedback", "Heading2"), para(data["feedback"])])
    if data["strengths"] or data["weaknesses"]:
        story.extend([Spacer(1, 4 * mm)])
        table([["Strengths", "To improve"], ["\n".join(f"• {s}" for s in data["strengths"]) or "-",
                                             "\n".join(f"• {w}" for w in data["weaknesses"]) or "-"]])
    story.extend([Spacer(1, 5 * mm), para("Questions and answers", "Heading2")])
    if not data["questions"]:
        story.append(para("No answers were recorded."))
    for q in data["questions"]:
        story.append(Spacer(1, 3 * mm))
        table([[f"Q{q['number']}{' (follow-up)' if q['followup'] else ''}", q["question"]],
               ["Answer", q["answer"] or ("(time ran out)" if q["timed_out"] else "(no answer)")],
               ["Verdict", f"{_verdict(q['verdict'])}{' - ' + q['reason'] if q['reason'] else ''}"],
               ["Ideal answer", q["ideal_answer"] or "-"]], [32 * mm, None])
    if detail["events"]:
        story.extend([Spacer(1, 5 * mm), para("Proctoring warnings", "Heading2")])
        table([["Time (UTC)", "What happened", "Penalty"]] + [
            [(e.get("at") or "")[11:19], f"{e['kind'].replace('_', ' ')}{' - ' + e['detail'] if e.get('detail') else ''}", f"-{e['penalty']}"]
            for e in detail["events"]], [28 * mm, None, 20 * mm])
    story.extend([Spacer(1, 6 * mm), para(f"SkillDARA · generated {datetime.utcnow().strftime('%d %b %Y %H:%M')} UTC", "Normal")])
    doc.build(story)
    name = "".join(c if c.isalnum() else "_" for c in data["learner"] or "student")[:40]
    return buffer.getvalue(), f"mock-interview_{name}.pdf"
