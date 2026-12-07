"""Group Discussion (GD) post-session Human-only evaluation & report service.

Evaluates ONLY `speaker == 'human'` turns and ONLY after the discussion ends.
Never evaluates AI Agent 1 or AI Agent 2, and never generates scores when there
are zero human responses.
"""

from __future__ import annotations

import logging

from .groq_common import _chat, _extract_json
from .groq_gd import format_gd_context, normalize_gd_difficulty
from .level_rules import scoring_rule

logger = logging.getLogger(__name__)

GD_EVAL_METRICS = (
    "grammar",
    "vocabulary",
    "fluency",
    "clarity",
    "relevance",
    "logical_thinking",
    "confidence",
    "overall",
)


def _turn_field(turn, key: str, default=None):
    if isinstance(turn, dict):
        return turn.get(key, default)
    return getattr(turn, key, default)


def _clamp_nullable_score(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if num <= 10.0:
        num *= 10.0
    return round(max(0.0, min(100.0, num)), 1)


def _clean_list(items, limit: int = 5) -> list[str]:
    if not isinstance(items, list):
        return []
    result = []
    for item in items:
        text = str(item or "").strip()
        if text:
            result.append(text)
        if len(result) >= limit:
            break
    return result


def evaluate_gd_human_performance(
    topic_title: str,
    topic_description: str | None,
    difficulty: str,
    turns,
    ended_by_user: bool = False,
) -> dict:
    """Evaluate ONLY the Human participant after GD ends.

    Returns `has_evaluation=False` with `scores=None` if there are 0 human turns.
    """
    diff = normalize_gd_difficulty(difficulty)
    all_turns = list(turns or [])
    human_turns = [
        t for t in all_turns
        if _turn_field(t, "speaker") == "human" and str(_turn_field(t, "content") or "").strip()
    ]

    if not human_turns:
        return {
            "has_evaluation": False,
            "evaluation_available": False,
            "is_partial": False,
            "status": "incomplete",
            "human_turns_count": 0,
            "scores": None,
            "summary_feedback": None,
            "strengths": [],
            "weaknesses": [],
            "common_mistakes": [],
            "recommendation": None,
        }

    full_context = format_gd_context(all_turns)
    human_only_lines = [
        f"[Round {_turn_field(t, 'round_number', 1)}] Human: {str(_turn_field(t, 'content') or '').strip()}"
        for t in human_turns
    ]
    human_transcript = "\n".join(human_only_lines)

    system_prompt = (
        "You are an expert English Communication and Group Discussion evaluator. "
        "CRITICAL RULE: Evaluate ONLY the Human Participant's responses. "
        "NEVER evaluate, score, or critique AI Agent 1 or AI Agent 2; use their lines ONLY as context "
        "to judge the human's relevance and logical counter-reasoning. "
        "Return strict JSON only with keys: "
        '{"scores":{"grammar":0,"vocabulary":0,"fluency":0,"clarity":0,'
        '"relevance":0,"logical_thinking":0,"confidence":0,"overall":0},'
        '"summary_feedback":"...","strengths":["..."],"weaknesses":["..."],'
        '"common_mistakes":["..."],"recommendation":"..."}. '
        "All scores must be numbers from 0 to 100."
    )
    user_prompt = (
        f"Topic: {topic_title}\n"
        f"Description: {topic_description or topic_title}\n"
        f"Difficulty: {diff}\n"
        f"Early exit: {'yes (partial discussion)' if ended_by_user else 'no'}\n"
        f"{scoring_rule(diff)}\n\n"
        f"Full Group Discussion Context (do NOT score AI agents):\n{full_context}\n\n"
        f"Human Responses to Evaluate ({len(human_turns)} turn(s)):\n{human_transcript}"
    )

    try:
        raw = _chat(
            system_prompt,
            user_prompt,
            temperature=0.2,
            max_tokens=700,
            operation="gd.evaluate_human",
            module="gd",
            service="gd_report",
        )
        parsed = _extract_json(raw) or {}
    except Exception:
        logger.warning("GD post-session evaluation failed; returning unavailable evaluation", exc_info=True)
        return {
            "has_evaluation": True,
            "evaluation_available": False,
            "is_partial": bool(ended_by_user),
            "status": "early_ended" if ended_by_user else "completed",
            "human_turns_count": len(human_turns),
            "scores": {m: None for m in GD_EVAL_METRICS},
            "summary_feedback": (
                "Automated AI evaluation is temporarily unavailable. Your Group Discussion transcript has been saved."
            ),
            "strengths": [],
            "weaknesses": [],
            "common_mistakes": [],
            "recommendation": "Review your saved transcript and try again when the AI evaluator is available.",
        }

    raw_scores = parsed.get("scores") if isinstance(parsed.get("scores"), dict) else {}
    scores = {metric: _clamp_nullable_score(raw_scores.get(metric)) for metric in GD_EVAL_METRICS}
    if scores["overall"] is None:
        present = [v for k, v in scores.items() if k != "overall" and v is not None]
        scores["overall"] = round(sum(present) / len(present), 1) if present else None

    return {
        "has_evaluation": True,
        "evaluation_available": any(v is not None for v in scores.values()),
        "is_partial": bool(ended_by_user),
        "status": "early_ended" if ended_by_user else "completed",
        "human_turns_count": len(human_turns),
        "scores": scores,
        "summary_feedback": str(parsed.get("summary_feedback") or "").strip() or None,
        "strengths": _clean_list(parsed.get("strengths")),
        "weaknesses": _clean_list(parsed.get("weaknesses")),
        "common_mistakes": _clean_list(parsed.get("common_mistakes")),
        "recommendation": str(parsed.get("recommendation") or "").strip() or None,
    }


def generate_gd_report_pdf(session, learner_name: str = "Learner") -> bytes:
    """Generate a learner-facing Group Discussion Assessment PDF."""
    import json
    from io import BytesIO
    from xml.sax.saxutils import escape

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    from app.utils.score_utils import to_score10

    teal = colors.HexColor("#0E90B4")
    ink = colors.HexColor("#1A202C")
    muted = colors.HexColor("#5A6A80")
    line = colors.HexColor("#E2E8F0")
    soft = colors.HexColor("#F7FAFC")

    def _safe_json_list(raw):
        if not raw:
            return []
        try:
            data = json.loads(raw)
            return [str(x).strip() for x in data if str(x or "").strip()] if isinstance(data, list) else []
        except (TypeError, json.JSONDecodeError):
            return []

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"Group Discussion Report - Session {session.id}",
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("GdTitle", parent=styles["Heading1"], fontSize=17, textColor=ink, spaceAfter=4)
    meta_style = ParagraphStyle("GdMeta", parent=styles["Normal"], fontSize=9.5, textColor=muted, spaceAfter=8)
    section_style = ParagraphStyle("GdSection", parent=styles["Heading2"], fontSize=12, textColor=teal, spaceBefore=10, spaceAfter=4)
    body_style = ParagraphStyle("GdBody", parent=styles["Normal"], fontSize=10, textColor=ink, leading=14, spaceAfter=4)
    small_style = ParagraphStyle("GdSmall", parent=styles["Normal"], fontSize=9, textColor=muted, leading=12, spaceAfter=3)

    story = []
    story.append(Paragraph("Group Discussion Assessment Report", title_style))
    date_str = session.created_at.strftime("%Y-%m-%d %H:%M UTC") if getattr(session, "created_at", None) else "—"
    story.append(
        Paragraph(
            escape(
                f"Learner: {learner_name}  |  Topic: {session.topic_title}  |  "
                f"Difficulty: {(session.difficulty or 'medium').title()}  |  "
                f"Rounds: {session.current_round}/{session.total_rounds}  |  "
                f"Human Turns: {session.human_turns_count or 0}  |  Date: {date_str}"
            ),
            meta_style,
        )
    )
    story.append(HRFlowable(width="100%", thickness=1, color=line, spaceAfter=8))

    metric_rows = [
        ("Overall", getattr(session, "overall_score", None)),
        ("Grammar", getattr(session, "grammar_score", None)),
        ("Vocabulary", getattr(session, "vocabulary_score", None)),
        ("Fluency", getattr(session, "fluency_score", None)),
        ("Clarity", getattr(session, "clarity_score", None)),
        ("Relevance", getattr(session, "relevance_score", None)),
        ("Logical Thinking", getattr(session, "logical_thinking_score", None)),
        ("Confidence", getattr(session, "confidence_score", None)),
    ]
    available_metrics = [(label, val) for label, val in metric_rows if val is not None]

    story.append(Paragraph("Performance Scorecard", section_style))
    if not (session.human_turns_count or 0):
        story.append(
            Paragraph(
                "Evaluation unavailable: no human responses were submitted during this discussion, so no scores were generated.",
                body_style,
            )
        )
    elif not available_metrics:
        story.append(
            Paragraph(
                "Evaluation unavailable: automated AI scoring was not available for this session. Your transcript is preserved below.",
                body_style,
            )
        )
    else:
        table_data = [["Metric", "Score (0-100)", "Score (0-10)"]]
        for label, val in available_metrics:
            score100 = int(round(float(val)))
            score10 = to_score10(val)
            table_data.append([label, f"{score100}/100", f"{score10}/10" if score10 is not None else "—"])
        tbl = Table(table_data, colWidths=[70 * mm, 50 * mm, 50 * mm])
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), teal),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9.5),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, soft]),
            ("GRID", (0, 0), (-1, -1), 0.5, line),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(tbl)
        story.append(Spacer(1, 6))

    if getattr(session, "summary_feedback", None):
        story.append(Paragraph("Summary Feedback", section_style))
        story.append(Paragraph(escape(str(session.summary_feedback)), body_style))

    strengths = _safe_json_list(getattr(session, "strengths_json", None))
    if strengths:
        story.append(Paragraph("Strengths", section_style))
        for item in strengths:
            story.append(Paragraph(f"• {escape(item)}", body_style))

    weaknesses = _safe_json_list(getattr(session, "weaknesses_json", None))
    if weaknesses:
        story.append(Paragraph("Areas to Improve", section_style))
        for item in weaknesses:
            story.append(Paragraph(f"• {escape(item)}", body_style))

    mistakes = _safe_json_list(getattr(session, "common_mistakes_json", None))
    if mistakes:
        story.append(Paragraph("Common Mistakes", section_style))
        for item in mistakes:
            story.append(Paragraph(f"• {escape(item)}", body_style))

    if getattr(session, "recommendation", None):
        story.append(Paragraph("Recommendation", section_style))
        story.append(Paragraph(escape(str(session.recommendation)), body_style))

    turns = list(getattr(session, "turns", None) or [])
    if turns:
        story.append(Paragraph("Discussion Transcript", section_style))
        for turn in turns:
            label = SPEAKER_LABELS_MAP.get(turn.speaker, turn.speaker)
            story.append(
                Paragraph(
                    f"<b>[Round {turn.round_number}] {escape(label)}:</b> {escape(str(turn.content or ''))}",
                    small_style,
                )
            )

    doc.build(story)
    return buf.getvalue()


SPEAKER_LABELS_MAP = {
    "agent_1": "Arjun (Proponent)",
    "agent_2": "Meera (Challenger)",
    "human": "You (Participant)",
}
