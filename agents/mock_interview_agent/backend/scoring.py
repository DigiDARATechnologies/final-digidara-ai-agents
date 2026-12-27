"""Deterministic per-question scoring for completed interviews."""

import logging

logger = logging.getLogger(__name__)

VERDICT_MARKS = {
    "correct": 1,
    "partial": 0.5,
    "wrong": 0,
}


def build_scorecard(rows):
    """
    Score planned questions, preserving historical follow-up rows in old reports.

    A historical follow-up verdict replaces its parent verdict when present.
    Returns (scorecard, total_marks, max_marks).
    """
    scorecard = []
    i = 0

    while i < len(rows):
        row = rows[i]
        if row["is_followup"]:
            # Skip an orphan follow-up defensively.
            i += 1
            continue

        followup = None
        if i + 1 < len(rows) and rows[i + 1]["is_followup"]:
            followup = rows[i + 1]
            i += 2
        else:
            i += 1

        effective_verdict = (
            followup["verdict"]
            if followup and followup["verdict"]
            else row["verdict"]
        )
        effective_ideal_answer = (
            followup.get("ideal_answer")
            if followup and followup.get("ideal_answer")
            else row.get("ideal_answer")
        )
        marks = VERDICT_MARKS.get(effective_verdict) if effective_verdict else None
        status = (
            "timed_out" if row.get("timed_out") else
            "skipped" if row.get("processing_status") == "skipped" else
            "revealed" if row.get("processing_status") == "revealed" else
            "answered" if row.get("answer") is not None else "unanswered"
        )
        if status in {"timed_out", "skipped", "revealed"}:
            marks = 0

        display_answer = (
            "Not answered (time expired)" if status == "timed_out" else
            "Skipped" if status == "skipped" else
            "Revealed by AI" if status == "revealed" else row["answer"]
        )

        scorecard.append({
            "question_number": len(scorecard) + 1,
            "question": row["question"],
            "answer": display_answer,
            "answer_audio_path": row.get("answer_audio_path"),
            "followup": ({
                "question": followup["question"],
                "answer": followup["answer"],
                "answer_audio_path": followup.get("answer_audio_path"),
                "verdict": followup["verdict"],
                "verdict_reason": followup["verdict_reason"],
            } if followup else None),
            "verdict": effective_verdict,
            "verdict_reason": (
                followup["verdict_reason"]
                if followup and followup["verdict"]
                else row["verdict_reason"]
            ),
            "ideal_answer": effective_ideal_answer,
            "marks": marks,
            "status": status,
            "timed_out": bool(row.get("timed_out")),
        })

    total_marks = sum(
        item["marks"] for item in scorecard if item["marks"] is not None
    )
    max_marks = len(scorecard)
    return scorecard, total_marks, max_marks


def summarize_scorecard_counts(scorecard):
    """Return separate counts for correct, partially correct, incorrect, skipped, revealed, and timed_out items."""
    counts = {
        "correct": 0,
        "partially_correct": 0,
        "incorrect": 0,
        "skipped": 0,
        "revealed": 0,
        "timed_out": 0,
    }
    for item in scorecard or []:
        status = item.get("status")
        if status == "skipped":
            counts["skipped"] += 1
        elif status == "revealed":
            counts["revealed"] += 1
        elif status == "timed_out":
            counts["timed_out"] += 1
        elif item.get("verdict") == "correct":
            counts["correct"] += 1
        elif item.get("verdict") == "partial":
            counts["partially_correct"] += 1
        elif item.get("verdict") == "wrong":
            counts["incorrect"] += 1
    return counts


# Delivery scores (communication, confidence) are judged from a text
# transcript, so they may only stray this far from the marks' share out of 10.
DELIVERY_TOLERANCE = 3.0


def _clamp(value, low, high):
    return min(high, max(low, value))


def align_scores_with_marks(result, total_marks, max_marks):
    """Make the report's scores follow the scorecard the learner can see.

    - Knowledge score is the marks' share out of 10 (4/5 correct -> 8/10),
      so the same answers always give the same number.
    - Communication and confidence stay the evaluator's judgement, but within
      DELIVERY_TOLERANCE of that share: one correct answer out of five cannot
      come with a 9/10 for delivery.
    - Overall is 70% knowledge and 30% the average of the two delivery scores.
    """
    if not max_marks:
        return result
    knowledge = round(float(total_marks) / max_marks * 10, 1)
    low = max(0.0, knowledge - DELIVERY_TOLERANCE)
    high = min(10.0, knowledge + DELIVERY_TOLERANCE)
    delivery = []
    for field in ("communication_clarity", "confidence"):
        value = result.get(field)
        if value is None:
            continue
        clamped = round(_clamp(float(value), low, high), 1)
        result[field] = clamped
        delivery.append(clamped)
    result["technical_accuracy"] = knowledge
    if delivery:
        overall = 0.7 * knowledge + 0.3 * (sum(delivery) / len(delivery))
    else:
        overall = knowledge
    result["overall_score"] = round(_clamp(overall, 0.0, 10.0), 1)
    logger.info(
        "Scores from scorecard marks %s/%s: knowledge=%s overall=%s delivery=%s",
        total_marks, max_marks, knowledge, result["overall_score"], delivery,
    )
    return result
