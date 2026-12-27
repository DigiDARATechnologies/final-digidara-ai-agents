"""Interview lifecycle and usage routes."""

import logging
import json
import io
import os
import re
import time
from uuid import UUID

from flask import Blueprint, jsonify, request, send_file

import db
import groq_client
import learner_context
import scoring
from http_context import log, set_log_context
from policies import completion_progress, exit_transition
from routes.answers import issue_next_question_on_resume
from runtime_state import dashboard_cache
from services.interview_state import (
    active_interview_payload,
    daily_answered_count,
    merge_question_context,
    merge_topic_area_context,
    quota_payload,
    recent_questions_for_student,
    recent_topic_areas_for_student,
    format_question_for_display,
)
from services.focus_tracking import finalize_open_focus_events, focus_summary
from services import interview_memory
from services.conversation import conversation_for_scoring
from services.ai_usage import track_ai_usage
from services.interview_evaluation_lock import interview_evaluation_lock
from services.role_interviews import (
    normalize_weak_topic_areas,
    role_subject_prompt,
    subject_breakdown,
    subject_for_question,
)
from services.question_history import (
    get_recent_asked_history,
    get_recent_skill_coverage,
    prioritize_skill_areas,
    question_hash,
    record_served_questions,
)
from services.background_question_search import schedule_live_question_search
from services.report_pdf import generate_interview_report_pdf
from settings import (
    ALLOWED_QUESTION_COUNTS,
    DAILY_LIMIT_ENABLED,
    DAILY_LIMIT_MESSAGE,
    MAX_SUBJECT_LENGTH,
)
from validation import ValidationError, bounded_int, positive_int, text


interviews_bp = Blueprint("interviews", __name__)
logger = logging.getLogger(__name__)


def _apply_unanswered_score_adjustment(result, rows):
    """Ensure unanswered main questions receive no share of interview scores.

    The final evaluator receives answered pairs only, so its 0-10 quality
    scores describe the answered subset.  Scale those dimensions by the
    answered fraction of the planned main questions before persisting them.
    This keeps the scorecard's explicit ``1 / N`` marks and leaves historical
    follow-up rows out of the denominator.
    """
    main_rows = [row for row in rows if not row.get("is_followup")]
    total = len(main_rows)
    answered = sum(
        1 for row in main_rows
        if row.get("answer") is not None
        and not row.get("timed_out")
        and row.get("processing_status") not in ("skipped", "revealed")
    )
    if not total or answered >= total:
        return result
    factor = answered / total
    for field in ("overall_score", "technical_accuracy", "communication_clarity", "confidence"):
        value = result.get(field)
        if value is not None:
            result[field] = round(float(value) * factor, 1)
    logger.info(
        "Scaled interview scores for unanswered questions: answered=%s total=%s factor=%.3f",
        answered, total, factor,
    )
    return result


# Answers re-evaluated per request when one request for every answer comes
# back incomplete or times out. Smaller than the usual 5-question interview, so
# the retry is a lighter request instead of the same one that just failed.
EVALUATION_CHUNK_SIZE = 2
# The gateway gives end_interview 180 seconds, and one AI call can take a minute
# when OpenAI is slow (20 seconds, three tries). No new evaluation call starts
# after EVALUATION_BUDGET_SECONDS, and the final one only starts before
# FINAL_EVALUATION_LATEST_START_SECONDS: past those the learner gets a clean
# "retry", which resumes from the verdicts already saved.
EVALUATION_BUDGET_SECONDS = 100
FINAL_EVALUATION_LATEST_START_SECONDS = 110


def _provisional_report_payload(interview_row, interview_id, rows, reason):
    """Build a visible, retryable report from persisted per-question scores."""
    scorecard, total_marks, max_marks = scoring.build_scorecard(rows)
    status_counts = scoring.summarize_scorecard_counts(scorecard)
    score = round((total_marks / max_marks) * 10, 1) if max_marks else 0.0
    try:
        role_breakdown = (
            subject_breakdown(rows)
            if interview_row.get("interview_mode") in {"role", "weak_topic_practice"}
            else None
        )
    except Exception:
        log(logging.WARNING, "provisional_subject_breakdown_failed",
            "Could not calculate provisional role breakdown", exc_info=True)
        role_breakdown = None

    strengths = (role_breakdown or {}).get("strong_subjects", [])
    weaknesses = (role_breakdown or {}).get("weak_subjects", [])
    weaknesses += (role_breakdown or {}).get("not_assessed_subjects", [])
    if not strengths:
        strengths = ["Your submitted answers have been saved."]
    if not weaknesses:
        weaknesses = ["AI summary and detailed feedback are still pending."]
    integrity = {}
    try:
        integrity = focus_summary(interview_id)
    except Exception:
        log(logging.WARNING, "provisional_focus_summary_failed",
            "Could not calculate provisional interview focus summary", exc_info=True)
    return {
        "interview_id": interview_id,
        "round_type": interview_row["round_type"],
        "interview_mode": interview_row.get("interview_mode", "course"),
        "role_name": interview_row.get("role_name"),
        "overall_score": score,
        "technical_accuracy": score,
        "communication_clarity": None,
        "confidence": None,
        "strengths": json.dumps(strengths[:4], ensure_ascii=False),
        "weaknesses": json.dumps(weaknesses[:4], ensure_ascii=False),
        "feedback": (
            "This provisional report uses the question scores already saved. "
            "The detailed AI evaluation is still generating; retry to complete your report."
        ),
        "proctoring_note": (
            "Camera and integrity observations are handled separately and are not part of the interview answer score."
        ),
        "question_results": rows,
        "scorecard": scorecard,
        "status_counts": status_counts,
        "total_marks": total_marks,
        "max_marks": max_marks,
        "subject_breakdown": role_breakdown,
        "provisional": True,
        "report_status": "provisional",
        "retryable": True,
        "report_message": "Your saved answers are shown below. The full report is still generating; you can retry safely.",
        **integrity,
    }


def _provisional_report_response(interview_row, interview_id, rows, reason):
    return jsonify(_provisional_report_payload(interview_row, interview_id, rows, reason))


def _unanswered(row):
    return bool(row.get("timed_out") or row.get("processing_status") in ("skipped", "revealed"))


def _evaluate_chunk(interview_row, interview_id, rows):
    """Return individually valid results keyed by question row ID.

    Full ordered replies numbered 1..N remain supported for older model
    responses. Partial replies must carry the actual question IDs, so a result
    can never accidentally be applied to the wrong answer.
    """
    with track_ai_usage(
        student_id=interview_row["student_id"],
        interview_id=interview_id,
        request_type="answer_evaluation_batch",
    ):
        evaluations = groq_client.evaluate_answers_batch(
            interview_row["round_type"], interview_row["subject"], interview_row["difficulty"],
            [
                {"question_id": row["id"], "question": row["question"], "answer": row.get("answer") or "",
                 "unanswered": _unanswered(row)}
                for row in rows
            ],
        )
    if not isinstance(evaluations, list):
        return {}
    by_id = {}
    ids = {int(row["id"]) for row in rows}
    returned_ids = [item.get("question_id") for item in evaluations if isinstance(item, dict)]
    parsed_ids = [_as_int(value) for value in returned_ids]
    use_ids = len(returned_ids) == len(evaluations) and set(parsed_ids) == ids
    ordinal_ids = len(evaluations) == len(rows) and parsed_ids == list(range(1, len(rows) + 1))
    for position, item in enumerate(evaluations):
        if not isinstance(item, dict):
            logger.warning("Ignoring malformed batch evaluation item for interview %s", interview_id)
            continue
        if use_ids:
            row_id = _as_int(item.get("question_id"))
        elif ordinal_ids:
            row_id = int(rows[position]["id"])
        else:
            # Partial results can only be safely associated via the actual
            # database row ID. Missing, duplicate, or out-of-scope IDs are
            # omitted and retried by _batch_evaluations_or_error.
            row_id = _as_int(item.get("question_id"))
            if row_id not in ids:
                logger.warning("Ignoring unmatched batch evaluation item for interview %s", interview_id)
                continue
        if row_id in by_id:
            logger.warning("Ignoring duplicate batch evaluation for interview %s question %s", interview_id, row_id)
            continue
        row = next((r for r in rows if int(r["id"]) == row_id), None)
        if row is None:
            continue
        item = {**item, "question_id": row_id}
        if _unanswered(row):
            if item.get("verdict") is not None:
                logger.warning("Ignoring provider verdict for unanswered question %s", row_id)
            item["verdict"] = None
            item["reason"] = None
        elif item.get("verdict") not in {"correct", "partial", "wrong"}:
            continue
        by_id[row_id] = item
    return by_id


def _as_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _clean_resume_context(value):
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValidationError("resume_context must be an object.")
    cleaned = {}
    for field in ("skills", "projects", "experience", "internships"):
        items = value.get(field, [])
        if not isinstance(items, list) or not all(isinstance(item, str) for item in items):
            raise ValidationError(f"resume_context.{field} must be a list of text items.")
        cleaned[field] = [" ".join(item.split())[:260] for item in items if item.strip()][:12]
    cleaned["target_role"] = " ".join(str(value.get("target_role") or "").split())[:150]
    return cleaned


def _resume_question_areas(resume_context, skills):
    """Schedule resume evidence categories before rotating through skills."""
    if not resume_context:
        return list(skills or [])
    areas = []
    if resume_context.get("projects"):
        areas.append("resume project discussion")
    if resume_context.get("experience"):
        areas.append("resume work experience")
    if resume_context.get("internships"):
        areas.append("resume internship experience")
    areas.extend(skills or [])
    return areas or ["resume experience"]


def _batch_evaluations_or_error(interview_row, interview_id, pending_rows):
    """Evaluate every pending answer without leaking 500s: one request for all
    of them first; anything missing or invalid is asked again in small groups
    (with one retry each). Fails only if an answered question still has no
    valid verdict."""
    results = {}
    started = time.monotonic()
    try:
        results.update(_evaluate_chunk(interview_row, interview_id, pending_rows))
    except Exception:
        logger.exception(
            "Batch evaluation failed; retrying missing answers in smaller groups",
            extra={"event": "interview_batch_evaluation_failed",
                   "interview_id": interview_id,
                   "student_id": interview_row.get("student_id"),
                   "difficulty": interview_row.get("difficulty")},
        )
    for attempt in range(2):
        missing = [row for row in pending_rows if int(row["id"]) not in results]
        if not missing or time.monotonic() - started >= EVALUATION_BUDGET_SECONDS:
            break
        logger.warning("Re-evaluating %s answer(s) in groups of %s (attempt %s) for interview %s",
                       len(missing), EVALUATION_CHUNK_SIZE, attempt + 1, interview_id)
        for start in range(0, len(missing), EVALUATION_CHUNK_SIZE):
            if time.monotonic() - started >= EVALUATION_BUDGET_SECONDS:
                break
            try:
                results.update(_evaluate_chunk(interview_row, interview_id, missing[start:start + EVALUATION_CHUNK_SIZE]))
            except Exception:
                logger.exception(
                    "A batch evaluation retry failed",
                    extra={"event": "interview_batch_evaluation_group_failed",
                           "interview_id": interview_id,
                           "student_id": interview_row.get("student_id"),
                           "difficulty": interview_row.get("difficulty"),
                           "attempt": attempt + 1},
                )
    # An unanswered question needs no verdict: an omitted one gets an empty result.
    for row in pending_rows:
        if int(row["id"]) not in results and _unanswered(row):
            logger.warning("Batch evaluation omitted unanswered question %s", row["id"])
            results[int(row["id"])] = {"question_id": int(row["id"]), "verdict": None, "reason": None, "ideal_answer": None}
    missing = [row["id"] for row in pending_rows if int(row["id"]) not in results]
    if missing:
        logger.error(
            "Some answer rows still have no valid evaluation after retries",
            extra={"event": "interview_batch_evaluation_missing_verdicts",
                   "interview_id": interview_id,
                   "student_id": interview_row.get("student_id"),
                   "difficulty": interview_row.get("difficulty"),
                   "missing_question_ids": missing},
        )
        # Keep what was graded, so a retry only asks about the rest.
        for row in pending_rows:
            item = results.get(int(row["id"]))
            if item and item.get("verdict") is not None:
                db.query(
                    "UPDATE interview_details SET verdict=%s, verdict_reason=%s, ideal_answer=%s, processing_status='evaluated' WHERE id=%s",
                    (item["verdict"], item.get("reason"), item.get("ideal_answer"), row["id"]),
                )
        return None, f"No valid evaluation for {len(missing)} answer(s)."
    for item in results.values():
        if item.get("verdict") is None and not item.get("ideal_answer"):
            logger.warning("Batch evaluation omitted ideal_answer for unanswered question %s", item["question_id"])
    return [results[int(row["id"])] for row in pending_rows], None


def _live_web_search_enabled():
    """Return whether optional source-backed question search is enabled."""
    return os.environ.get("ENABLE_LIVE_WEB_SEARCH", "false").strip().casefold() in {
        "1", "true", "yes", "on"
    }


def _generate_unique_question(generate, already_asked_hashes, asked_context):
    """Retry an exact historical hash collision twice without failing a session."""
    for attempt in range(3):
        generated = generate(asked_context)
        if question_hash(generated["question"]) not in already_asked_hashes:
            return generated
        log(logging.WARNING, "historical_question_collision", "Generated question matched recent completed history", attempt=attempt + 1)
        asked_context.append(generated["question"])
    log(logging.WARNING, "historical_question_collision_allowed", "Allowed a repeated question after two regeneration attempts")
    return generated


@interviews_bp.route("/start_interview", methods=["POST"])
def start_interview():
    request_started_at = time.perf_counter()
    timing = {
        "role_subjects_resolved_seconds": 0.0,
        "skill_inference_seconds": 0.0,
        "question_generation_seconds": 0.0,
        "db_write_seconds": 0.0,
        "background_schedule_seconds": 0.0,
    }
    data = request.get_json(silent=True) or {}
    resume_context = _clean_resume_context(data.get("resume_context"))
    student_id = positive_int(data.get("student_id"), "student_id")
    set_log_context(student_id=student_id)
    round_type = text(
        data.get("round_type"), "round_type", required=True, max_length=20
    ).lower()
    if round_type not in {"technical", "hr"}:
        raise ValidationError("round_type must be technical or hr.")
    interview_mode = text(
        data.get("interview_mode", "course"), "interview_mode", required=True,
        max_length=32,
    ).lower()
    if interview_mode not in {"course", "custom_topic", "role", "weak_topic_practice"}:
        raise ValidationError("interview_mode is invalid.")
    if resume_context and (interview_mode != "role" or round_type != "technical"):
        raise ValidationError("Resume-based interviews must use the technical role workflow.")

    raw_subject = data.get("subject")
    subject = raw_subject.strip() if isinstance(raw_subject, str) else None
    explicit_subject_scope = data.get("resolved_subjects") is not None
    difficulty = text(
        data.get("difficulty"), "difficulty", required=True, max_length=20
    ).lower()
    if difficulty not in {"beginner", "intermediate", "advanced"}:
        raise ValidationError(
            "difficulty must be beginner, intermediate, or advanced."
        )

    role_name = text(data.get("role_name"), "role_name", max_length=150)
    technical_only_roles = {
        "python", "sql", "flask", "django", "react", "java", "javascript",
        "typescript", "c", "c++", "c#",
    }
    resolved_subjects = data.get("resolved_subjects")
    if interview_mode in {"role", "weak_topic_practice"}:
        if round_type != "technical" or not role_name:
            raise ValidationError("Role interviews require a technical role name.")
        if resolved_subjects is not None:
            if not isinstance(resolved_subjects, list) or not all(isinstance(item, str) for item in resolved_subjects):
                raise ValidationError("resolved_subjects must be a list of subjects.")
            resolved_subjects = [item.strip().lower() for item in resolved_subjects if item.strip()]
        elif role_name.strip().casefold() in technical_only_roles:
            # A technology-specific role is a deliberate single-skill interview.
            resolved_subjects = [role_name.strip()]
        else:
            try:
                role_resolution_started_at = time.perf_counter()
                with track_ai_usage(student_id=student_id, request_type="role_decomposition"):
                    resolved_subjects = groq_client.resolve_role_subjects(role_name)
                timing["role_subjects_resolved_seconds"] = round(
                    time.perf_counter() - role_resolution_started_at, 4
                )
                log(
                    logging.INFO,
                    "role_subjects_resolved",
                    "Resolved role subjects for interview start",
                    elapsed_seconds=timing["role_subjects_resolved_seconds"],
                    role=role_name,
                )
            except Exception:
                log(logging.ERROR, "role_decomposition_failed", "Role decomposition failed", exc_info=True)
                return jsonify({"error": "The role could not be mapped to interview subjects. Please try again."}), 503
        if interview_mode == "weak_topic_practice":
            resolved_subjects = normalize_weak_topic_areas(resolved_subjects)
            log(
                logging.INFO,
                "weak_topic_retest_scope_resolved",
                "Resolved weak-topic retest to exact skill areas",
                role=role_name,
                skill_areas=resolved_subjects,
            )
        if not 1 <= len(resolved_subjects) <= 10:
            raise ValidationError("Role interviews need between 1 and 10 skill areas.")
        subject = resolved_subjects[0]
    elif interview_mode == "custom_topic" and round_type == "technical" and resolved_subjects is not None:
        if not isinstance(resolved_subjects, list) or not all(isinstance(item, str) for item in resolved_subjects):
            raise ValidationError("resolved_subjects must be a list of topics.")
        topics = []
        seen_topics = set()
        for item in resolved_subjects:
            topic = item.strip()
            if not topic or len(topic) > MAX_SUBJECT_LENGTH:
                continue
            key = topic.casefold()
            if key not in seen_topics:
                seen_topics.add(key)
                topics.append(topic)
        if not 1 <= len(topics) <= 10:
            raise ValidationError("Custom-topic interviews need between 1 and 10 topics.")
        resolved_subjects = topics
        subject = topics[0]
    elif round_type == "technical" and not subject:
        raise ValidationError("Select a preset subject or enter a custom topic.")
    if subject and len(subject) > MAX_SUBJECT_LENGTH:
        raise ValidationError(
            f"Subject must be {MAX_SUBJECT_LENGTH} characters or fewer."
        )
    if round_type == "hr":
        subject = None
        role_name = None
        resolved_subjects = None

    num_questions = bounded_int(
        data.get("num_questions", 10), "num_questions", 1, 15
    )
    if num_questions not in ALLOWED_QUESTION_COUNTS:
        raise ValidationError("num_questions must be one of 5, 10, or 15.")
    interview_style = (text(data.get("interview_style"), "interview_style", max_length=20) or "standard").lower()
    if interview_style not in {"standard", "conversational"}:
        raise ValidationError("interview_style must be standard or conversational.")

    student, _ = db.query(
        "SELECT id FROM students WHERE id = %s", (student_id,), fetchone=True
    )
    if not student:
        return jsonify({"error": "Student not found."}), 404

    answered_count = daily_answered_count(student_id)
    quota = quota_payload(answered_count)

    existing = active_interview_payload(student_id)
    if existing and existing["active"]:
        set_log_context(interview_id=existing["interview_id"])
        return jsonify({
            **existing,
            "resumed_existing": True,
            "message": "Resuming your interview already in progress.",
            "requested_questions": existing["total_questions"],
            "quota_adjusted": False,
            **quota,
        })
    if quota["daily_limit_reached"]:
        return jsonify({
            "error": DAILY_LIMIT_MESSAGE,
            "message": DAILY_LIMIT_MESSAGE,
            **quota,
        }), 429

    requested_questions = num_questions
    if DAILY_LIMIT_ENABLED:
        num_questions = min(requested_questions, quota["daily_remaining"])

    history_subject = role_name if interview_mode in {"role", "weak_topic_practice"} else subject
    history_scope = history_subject or "hr"
    already_asked_hashes, history_question_texts = get_recent_asked_history(
        student_id, round_type, history_scope, difficulty
    )
    previous_questions = recent_questions_for_student(
        student_id, round_type, history_subject, difficulty
    )
    question_context = merge_question_context(previous_questions, history_question_texts)
    previous_topic_areas = recent_topic_areas_for_student(
        student_id, round_type, history_subject
    )
    topic_area_context = merge_topic_area_context(previous_topic_areas)

    # Generate and persist every main question at session start. This keeps
    # question navigation independent of provider availability and avoids one
    # generation request for each answer in non-role modes.
    question_plan = None
    try:
        with track_ai_usage(
            student_id=student_id, request_type="initial_question_generation"
        ) as usage_scope:
            role_skill_scope = role_name or subject
            # A weak-topic retest is deliberately restricted to the exact
            # topic_area values flagged in the completed interview.  Do not
            # re-infer the full role skill list, which would dilute the retest.
            skill_inference_started_at = time.perf_counter()
            if interview_mode == "weak_topic_practice":
                role_skills = list(resolved_subjects)
            elif interview_mode == "role" and explicit_subject_scope:
                # A selected skill interview (for example, Python interview
                # within a Full Stack role) must stay within that explicit
                # scope instead of expanding back to every role skill.
                role_skills = list(resolved_subjects or [])
            elif interview_mode == "custom_topic" and explicit_subject_scope:
                # A custom-topic interview can rotate through the learner's
                # explicit topic list instead of collapsing it to the first
                # subject in the list.
                role_skills = list(resolved_subjects or [])
            elif round_type == "technical" and role_skill_scope:
                if interview_mode == "role":
                    inferred = groq_client.infer_role_skills(role_skill_scope, difficulty) or []
                    # For a role-wide interview, include resolved role subjects
                    # and the learner's saved skills, deduplicated. A narrowed
                    # explicit scope takes the branch above and is never widened.
                    own = learner_context.own_skills_for(role_name)
                    # Keep the role's core stack first, then add the student's
                    # saved skills so short interviews still cover the role.
                    combined = list(inferred) + own + list(resolved_subjects or [])
                    role_skills = []
                    seen_skill_keys = set()
                    for item in combined:
                        label = str(item).strip()
                        key = label.casefold()
                        if label and key not in seen_skill_keys:
                            seen_skill_keys.add(key)
                            role_skills.append(label)
                        if len(role_skills) == 10:
                            break
                else:
                    # A selected course/custom topic (Python, SQL, Flask, etc.)
                    # is the scope; do not infer unrelated technologies from it.
                    role_skills = [subject] if subject else None
            else:
                role_skills = None
            timing["skill_inference_seconds"] = round(
                time.perf_counter() - skill_inference_started_at, 4
            )
            log(
                logging.INFO,
                "role_skill_inference_completed",
                "Completed role-skill inference for interview start",
                elapsed_seconds=timing["skill_inference_seconds"],
                role=role_skill_scope,
            )
            if role_skills:
                log(
                    logging.INFO,
                    "role_skills_resolved",
                    "Resolved role skills before question-plan generation",
                    role=role_skill_scope,
                    skills=role_skills,
                )
            prioritized_skills = role_skills
            if role_skills and round_type == "technical" and interview_mode in {"role", "weak_topic_practice"}:
                recent_skill_coverage = get_recent_skill_coverage(
                    student_id, role_name, round_type, difficulty
                )
                prioritized_skills = prioritize_skill_areas(
                    role_skills, recent_skill_coverage
                )
                log(
                    logging.INFO,
                    "role_skill_coverage_prioritized",
                    "Prioritized least-recently-covered role skills for this interview",
                    role=role_name,
                    requested_questions=num_questions,
                    recent_skill_coverage=recent_skill_coverage,
                    prioritized_skills=prioritized_skills,
                )
            question_subject = subject_for_question(resolved_subjects, 0) if resolved_subjects else subject
            if interview_mode in {"role", "weak_topic_practice"}:
                plan_role = role_name
                plan_skills = prioritized_skills

                def generate_ai_question(asked, skill_area):
                    generated = groq_client.generate_question(
                        round_type, role_name, difficulty, list(asked),
                        topic_area_context,
                        role_context=role_subject_prompt(role_name, skill_area),
                        role_skills=role_skills,
                        skill_area=skill_area,
                        resume_context=resume_context,
                    )
                    return {**generated, "subject_tag": skill_area or subject_for_question(resolved_subjects, 0)}
            else:
                # A selected course/custom topic remains the scope. Inferred
                # subskills let the batch planner distribute questions within
                # that subject just as sequential generation did previously.
                plan_role = question_subject or "HR interview"
                plan_skills = role_skills if round_type == "technical" else None

                def generate_ai_question(asked, skill_area):
                    scoped_subject = (
                        skill_area or question_subject
                        if interview_mode == "custom_topic" and explicit_subject_scope
                        else question_subject
                    )
                    generated = groq_client.generate_question(
                        round_type, scoped_subject, difficulty,
                        asked_so_far=list(asked), recent_topic_areas=topic_area_context,
                        role_context=role_subject_prompt(role_name, skill_area)
                        if interview_mode == "role" and resolved_subjects else None,
                        role_skills=role_skills,
                        skill_area=skill_area,
                    )
                    return {**generated, "subject_tag": skill_area or scoped_subject}

            question_generation_started_at = time.perf_counter()
            question_plan = groq_client.build_interview_questions(
                plan_role, difficulty, round_type, num_questions, generate_ai_question,
                already_asked_hashes, plan_skills, question_context,
                skill_order=_resume_question_areas(resume_context, prioritized_skills)
                if resume_context else prioritized_skills
                if interview_mode in {"role", "weak_topic_practice"} else plan_skills,
                resume_context=resume_context,
            )
            timing["question_generation_seconds"] = round(
                time.perf_counter() - question_generation_started_at, 4
            )
            for index, planned_question in enumerate(question_plan):
                if interview_mode in {"role", "weak_topic_practice"}:
                    planned_question.setdefault("topic_area", "frequently asked interview question")
                    planned_question.setdefault(
                        "subject_tag", prioritized_skills[index % len(prioritized_skills)]
                        if prioritized_skills else subject_for_question(resolved_subjects, index)
                    )
                else:
                    planned_question.setdefault(
                        "topic_area", question_subject or "general interview"
                    )
                    planned_question.setdefault("subject_tag", question_subject)
            generated_question = question_plan[0]
            question_subject = generated_question.get("subject_tag") or question_subject
        question = generated_question["question"]
        topic_area = generated_question.get("topic_area")
    except Exception:
        log(
            logging.ERROR,
            "initial_question_generation_failed",
            "Initial question generation failed",
            exc_info=True,
        )
        return jsonify({
            "error": "The AI interviewer is temporarily unavailable. Please try again."
        }), 503

    try:
        db_write_started_at = time.perf_counter()
        creation = db.create_or_resume_interview(
            student_id,
            round_type,
            subject,
            difficulty,
            num_questions,
            question,
            topic_area,
            interview_mode=interview_mode,
            role_name=role_name,
            resolved_subjects=resolved_subjects,
            first_subject_tag=question_subject if resolved_subjects else subject,
            question_plan=question_plan,
            force_new=(interview_mode == "weak_topic_practice"),
        )
        timing["db_write_seconds"] = round(time.perf_counter() - db_write_started_at, 4)
        log(
            logging.INFO,
            "initial_interview_db_write_completed",
            "Persisted initial interview plan",
            elapsed_seconds=timing["db_write_seconds"],
        )
    except Exception:
        log(
            logging.ERROR,
            "interview_creation_failed",
            "Atomic interview creation failed; transaction rolled back",
            exc_info=True,
        )
        return jsonify({
            "error": (
                "The interview could not be created. No partial session was "
                "saved. Please try again."
            )
        }), 500

    if not creation["student_exists"]:
        return jsonify({"error": "Student not found."}), 404
    if not creation["created"]:
        if creation.get("needs_next_question"):
            issued, status = issue_next_question_on_resume(creation["interview_id"], creation["question_order"])
            if status != 200:
                return jsonify(issued), status
            if issued.get("done") or not issued.get("question"):
                return jsonify({"error": DAILY_LIMIT_MESSAGE, "message": DAILY_LIMIT_MESSAGE, **quota}), 429
            creation = {
                **creation, "question_order": issued["question_order"], "question": issued["question"],
                "topic_area": issued.get("topic_area"), "is_followup": False,
                "real_question_index": creation["real_question_index"] + 1,
            }
        return jsonify({
            "active": True,
            "interview_id": creation["interview_id"],
            "question_order": creation["question_order"],
            **format_question_for_display(creation),
            "topic_area": creation.get("topic_area"),
            "is_followup": creation["is_followup"],
            "difficulty": creation["difficulty"],
            "round_type": creation["round_type"],
            "total_questions": creation["total_questions"],
            "real_question_index": creation["real_question_index"],
            "requested_questions": creation["total_questions"],
            "quota_adjusted": False,
            "resumed_existing": True,
            "awaiting_report": bool(creation.get("awaiting_report")),
            "message": "Resuming your interview already in progress.",
            **quota,
        })

    interview_id = creation["interview_id"]
    if interview_style != "standard":
        db.query("UPDATE interviews SET interview_style = %s WHERE id = %s", (interview_style, interview_id))
    record_served_questions(
        student_id, round_type, history_scope, difficulty, interview_id,
        question_plan or [{**generated_question, "source": generated_question.get("source", "ai_generated")}],
    )
    if interview_mode == "role" and not resume_context and _live_web_search_enabled():
        background_schedule_started_at = time.perf_counter()
        schedule_live_question_search(
            interview_id,
            role_name,
            difficulty,
            round_type,
            min(5, num_questions // 2),
            role_skills,
            already_asked_hashes,
        )
        timing["background_schedule_seconds"] = round(
            time.perf_counter() - background_schedule_started_at, 4
        )
        log(
            logging.INFO,
            "background_live_question_search_scheduled",
            "Scheduled non-blocking live-question search after AI interview plan creation",
            interview_id=interview_id,
            role=role_name,
            elapsed_seconds=timing["background_schedule_seconds"],
        )
    elif interview_mode == "role":
        log(
            logging.INFO,
            "background_live_question_search_disabled",
            "Live web search is disabled or omitted for resume-grounded interviews",
            interview_id=interview_id,
            role=role_name,
            enabled=bool(not resume_context and _live_web_search_enabled()),
        )
    usage_scope.attach(interview_id, creation.get("first_detail_id"))
    set_log_context(interview_id=interview_id)
    if creation.get("orphaned_interview_id"):
        log(
            logging.WARNING,
            "questionless_interview_replaced",
            "Replaced a questionless active interview transactionally",
            old_interview_id=creation["orphaned_interview_id"],
        )

    total_seconds = round(time.perf_counter() - request_started_at, 4)
    known_seconds = sum(timing.values())
    log(
        logging.INFO,
        "start_interview_timing_summary",
        "Completed start-interview request timing breakdown",
        total_seconds=total_seconds,
        skill_inference_seconds=timing["skill_inference_seconds"],
        question_generation_seconds=timing["question_generation_seconds"],
        db_write_seconds=timing["db_write_seconds"],
        background_schedule_seconds=timing["background_schedule_seconds"],
        role_subjects_resolved_seconds=timing["role_subjects_resolved_seconds"],
        other_seconds=round(max(0.0, total_seconds - known_seconds), 4),
    )

    return jsonify({
        "interview_id": interview_id,
        "question_order": 1,
        **format_question_for_display(generated_question),
        # Additive plan metadata. The persisted rows remain authoritative, and
        # answer submission advances from those rows after a reload.
        "question_plan": [
            {
                "question_order": index,
                "question": item["question"],
                "topic_area": item.get("topic_area"),
                "subject_tag": item.get("subject_tag"),
                "is_followup": False,
            }
            for index, item in enumerate(question_plan, start=1)
        ],
        "topic_area": topic_area,
        "total_questions": num_questions,
        "requested_questions": requested_questions,
        "quota_adjusted": num_questions < requested_questions,
        **quota,
        "difficulty": difficulty,
        "round_type": round_type,
        "interview_mode": interview_mode,
        "interview_style": interview_style,
        "role_name": role_name,
        "resolved_subjects": resolved_subjects,
    })


@interviews_bp.route("/daily_usage/<int:student_id>", methods=["GET"])
def daily_usage(student_id):
    answered_count = daily_answered_count(student_id)
    return jsonify(quota_payload(answered_count))



@interviews_bp.route("/end_interview", methods=["POST"])
def end_interview():
    data = request.get_json(silent=True) or {}
    interview_id = positive_int(data.get("interview_id"), "interview_id")
    set_log_context(interview_id=interview_id)
    evaluation_lock = interview_evaluation_lock(interview_id)
    try:
        acquired = evaluation_lock.__enter__()
    except Exception:
        try:
            interview_context, _ = db.query(
                "SELECT student_id FROM interviews WHERE id = %s",
                (interview_id,), fetchone=True,
            )
            if interview_context:
                set_log_context(student_id=interview_context.get("student_id"))
        except Exception:
            logger.exception("Could not retrieve student context for failed evaluation lock; interview_id=%s", interview_id)
        log(
            logging.ERROR,
            "final_interview_evaluation_lock_failed",
            "Could not safely acquire the final evaluation lock",
            exc_info=True,
        )
        try:
            context, _ = db.query("SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True)
            fallback_rows, _ = db.query(
                "SELECT id, question_order, question, answer, time_taken_sec, is_followup, answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag, topic_area, timed_out, processing_status FROM interview_details WHERE interview_id=%s ORDER BY question_order, id",
                (interview_id,), fetch=True,
            )
            if context:
                set_log_context(student_id=context.get("student_id"))
                return _provisional_report_response(
                    context, interview_id, fallback_rows,
                    "The evaluation lock was temporarily unavailable.",
                )
        except Exception:
            logger.exception("Could not build a provisional report after lock failure; interview_id=%s", interview_id)
        return jsonify({"error": "The report is still processing. Please retry shortly.", "retryable": True, "interview_id": interview_id}), 503
    if not acquired:
        evaluation_lock.__exit__(None, None, None)
        log(
            logging.WARNING,
            "final_interview_evaluation_already_running",
            "A final evaluation for this interview is already running",
        )
        try:
            context, _ = db.query("SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True)
            fallback_rows, _ = db.query(
                "SELECT id, question_order, question, answer, time_taken_sec, is_followup, answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag, topic_area, timed_out, processing_status FROM interview_details WHERE interview_id=%s ORDER BY question_order, id",
                (interview_id,), fetch=True,
            )
            if context:
                set_log_context(student_id=context.get("student_id"))
                return _provisional_report_response(
                    context, interview_id, fallback_rows,
                    "Another evaluation request is already running.",
                )
        except Exception:
            logger.exception("Could not build a provisional report while another evaluation runs; interview_id=%s", interview_id)
        return jsonify({"error": "The report is still processing. Please retry shortly.", "retryable": True, "interview_id": interview_id}), 503
    try:
        return _end_interview_locked(interview_id)
    finally:
        evaluation_lock.__exit__(None, None, None)


def _end_interview_locked(interview_id):
    request_started = time.monotonic()
    db_started = request_started
    set_log_context(interview_id=interview_id)

    interview_row, _ = db.query(
        "SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True
    )
    if not interview_row:
        return jsonify({"error": "Interview not found."}), 404
    set_log_context(student_id=interview_row["student_id"])

    rows, _ = db.query(
        """SELECT question_order, id, question, answer, time_taken_sec, is_followup,
                  answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag, topic_area,
                  timed_out, processing_status
           FROM interview_details
           WHERE interview_id = %s
           ORDER BY question_order, id""",
        (interview_id,), fetch=True,
    )
    db_retrieval_ms = round((time.monotonic() - db_started) * 1000)
    answer_characters = sum(len(row.get("answer") or "") for row in rows)
    log(
        logging.INFO,
        "final_interview_evaluation_started",
        "Final report workflow started",
        difficulty=interview_row.get("difficulty"),
        round_type=interview_row.get("round_type"),
        camera_frames_in_evaluation=0,
        question_count=sum(1 for row in rows if not row.get("is_followup")),
        answer_characters=answer_characters,
        db_retrieval_ms=db_retrieval_ms,
        evaluator_model=getattr(groq_client, "EVAL_MODEL", "configured-evaluator"),
    )
    # Batch-evaluate all submitted answers once, then persist each result by
    # the database question id before building the final scorecard.
    batch_rows = [
        row for row in rows
        if not row.get("is_followup")
        and row.get("verdict") is None
        and (
            row.get("answer") is not None
            or row.get("timed_out")
            or row.get("processing_status") == "skipped"
            or (row.get("processing_status") == "revealed" and not row.get("ideal_answer"))
        )
    ]
    if interview_row["status"] == "in_progress" and batch_rows:
        # New interviews contain only main questions. Keep this filter for
        # historical interviews that already have follow-up rows.
        pending_rows = batch_rows
        batch_started = time.monotonic()
        evaluations, evaluation_error = _batch_evaluations_or_error(interview_row, interview_id, pending_rows)
        log(
            logging.INFO if not evaluation_error else logging.ERROR,
            "final_answer_batch_evaluation_finished",
            "Answer batch evaluation finished",
            duration_ms=round((time.monotonic() - batch_started) * 1000),
            pending_question_count=len(pending_rows),
            answer_characters=answer_characters,
            succeeded=evaluation_error is None,
        )
        if evaluation_error:
            log(logging.ERROR, "interview_answer_evaluation_incomplete",
                "Returning a provisional report because some answer verdicts are missing",
                reason=evaluation_error, interview_id=interview_id,
                student_id=interview_row.get("student_id"))
            rows, _ = db.query(
                "SELECT id, question_order, question, answer, time_taken_sec, is_followup, answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag, topic_area, timed_out, processing_status FROM interview_details WHERE interview_id=%s ORDER BY question_order, id",
                (interview_id,), fetch=True,
            )
            return _provisional_report_response(
                interview_row, interview_id, rows,
                "Some answer evaluations are not available yet.",
            )
        by_id = {int(item["question_id"]): item for item in evaluations}
        for row in pending_rows:
            item = by_id[int(row["id"])]
            if row.get("timed_out") or row.get("processing_status") in ("skipped", "revealed"):
                db.query("UPDATE interview_details SET ideal_answer=%s WHERE id=%s", (item.get("ideal_answer"), row["id"]))
            else:
                db.query("UPDATE interview_details SET verdict=%s, verdict_reason=%s, ideal_answer=%s, processing_status='evaluated' WHERE id=%s", (item["verdict"], item.get("reason"), item.get("ideal_answer"), row["id"]))
        rows, _ = db.query("SELECT id, question_order, question, answer, time_taken_sec, is_followup, answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag, topic_area, timed_out, processing_status FROM interview_details WHERE interview_id=%s ORDER BY question_order, id", (interview_id,), fetch=True)
    scorecard, total_marks, max_marks = scoring.build_scorecard(rows)
    role_breakdown = subject_breakdown(rows) if interview_row.get("interview_mode") in {"role", "weak_topic_practice"} else None

    if interview_row["status"] == "completed":
        # Also emit the budget line when a client retries end_interview after
        # the session was already finalized (the normal completion path has
        # emitted it immediately after its commit).
        try:
            usage_rows, _ = db.query(
                """SELECT request_type, COALESCE(SUM(total_tokens), 0) AS total_tokens
                   FROM ai_usage_records WHERE interview_id = %s GROUP BY request_type""",
                (interview_id,), fetch=True,
            )
            usage_iter = usage_rows if isinstance(usage_rows, list) else []
            usage_by_type = {r["request_type"]: int(r["total_tokens"] or 0) for r in usage_iter}
            generation_tokens = sum(usage_by_type.get(k, 0) for k in ("initial_question_generation", "next_question_generation", "followup_generation"))
            evaluation_tokens = usage_by_type.get("answer_evaluation", 0) + usage_by_type.get("answer_evaluation_batch", 0)
            scorecard_tokens = usage_by_type.get("final_interview_evaluation", 0)
            transcription_tokens = usage_by_type.get("audio_transcription", 0)
            total_tokens = sum(usage_by_type.values())
            log(
                logging.INFO,
                "interview_token_usage_summary",
                f"Interview {interview_id} total tokens: {total_tokens} (generation: {generation_tokens}, evaluation: {evaluation_tokens}, scorecard: {scorecard_tokens}, transcription: {transcription_tokens})",
                total_tokens=total_tokens,
                generation_tokens=generation_tokens,
                evaluation_tokens=evaluation_tokens,
                scorecard_tokens=scorecard_tokens,
                transcription_tokens=transcription_tokens,
                web_search_tokens=usage_by_type.get("web_search", 0),
            )
        except Exception:
            log(
                logging.WARNING,
                "interview_token_usage_summary_failed",
                "Could not calculate the post-completion token usage summary",
                exc_info=True,
            )
        try:
            integrity = focus_summary(interview_id)
        except Exception:
            log(logging.WARNING, "completed_interview_focus_summary_failed",
                "Could not load optional focus telemetry for the saved report",
                exc_info=True, interview_id=interview_id,
                student_id=interview_row.get("student_id"),
                difficulty=interview_row.get("difficulty"))
            integrity = {}
        return jsonify({
            "round_type": interview_row["round_type"],
            "interview_id": interview_id,
            "overall_score": interview_row["overall_score"],
            "technical_accuracy": interview_row["technical_accuracy"],
            "communication_clarity": interview_row["communication_clarity"],
            "confidence": interview_row["confidence"],
            "strengths": interview_row["strengths"],
            "weaknesses": interview_row["weaknesses"],
            "feedback": interview_row["feedback"],
            "question_results": rows,
            "scorecard": scorecard,
            "status_counts": scoring.summarize_scorecard_counts(scorecard),
            "total_marks": total_marks,
            "max_marks": max_marks,
            "interview_mode": interview_row.get("interview_mode", "course"),
            "role_name": interview_row.get("role_name"),
            "subject_breakdown": role_breakdown,
            "proctoring_note": "Camera and integrity observations are handled separately and are not part of the interview answer score.",
            **integrity,
        })
    if interview_row["status"] != "in_progress":
        return jsonify({"error": "Only an active interview can be completed."}), 409

    progress = completion_progress(rows, interview_row["num_questions"])
    if not progress["complete"]:
        # Should not happen when every question is finished: this says why it did
        # (each row's order, whether it has an answer, verdict, timeout and status).
        shape = [
            (row["question_order"], "F" if row["is_followup"] else "M", int(row.get("answer") is not None),
             row.get("verdict"), int(bool(row.get("timed_out"))), row.get("processing_status"))
            for row in rows
        ]
        log(logging.ERROR, "interview_not_ready_to_complete",
            f"Report refused: {progress['answered_main_questions']} of {progress['required_main_questions']} done; rows={shape}")
        return jsonify({
            "error": (
                "This interview is not ready to complete. Answer all main "
                "questions or exit the interview instead."
            ),
            **progress,
        }), 409

    qa_pairs = [
        {
            "question": row["question"],
            "answer": None if _unanswered(row) else row["answer"],
            "time_taken_sec": row["time_taken_sec"],
            "verdict": None if _unanswered(row) else row["verdict"],
            "status": (
                "timed_out" if row.get("timed_out") else
                "skipped" if row.get("processing_status") == "skipped" else
                "revealed" if row.get("processing_status") == "revealed" else
                "answered"
            ),
            "topic_area": row.get("topic_area") or row.get("subject_tag"),
            "timed_out": bool(row["timed_out"]),
        }
        for row in rows
        if not row.get("is_followup")
        and (row.get("answer") is not None or _unanswered(row))
    ]
    if time.monotonic() - request_started >= FINAL_EVALUATION_LATEST_START_SECONDS:
        log(logging.WARNING, "final_interview_evaluation_deferred", "Evaluation was slow; asking the learner to retry for the report",
            difficulty=interview_row.get("difficulty"), camera_frames_in_evaluation=0)
        return _provisional_report_response(
            interview_row, interview_id, rows,
            "The final AI evaluation was deferred because the request was near its time limit.",
        )
    # A conversational interview is scored on its whole conversation.
    conversation = None
    if (interview_row.get("interview_style") or "standard") == "conversational":
        try:
            conversation = conversation_for_scoring(interview_id)
        except Exception:
            log(logging.WARNING, "conversation_for_scoring_failed",
                "Could not load the conversation; scoring the answers only", exc_info=True)
    try:
        final_ai_started = time.monotonic()
        for attempt in range(2):
            try:
                with track_ai_usage(
                    student_id=interview_row["student_id"],
                    interview_id=interview_id,
                    request_type="final_interview_evaluation",
                ):
                    result = groq_client.evaluate_interview(
                        interview_row["round_type"], interview_row["subject"],
                        interview_row["difficulty"], qa_pairs,
                        **({"conversation": conversation} if conversation else {}),
                    )
                break
            except (ValueError, json.JSONDecodeError):
                if attempt:
                    raise
                log(logging.WARNING, "final_interview_evaluation_invalid_response",
                    "Final evaluation response was malformed; retrying once",
                    attempt=attempt + 1, interview_id=interview_id,
                    student_id=interview_row.get("student_id"), exc_info=True)
        log(
            logging.INFO,
            "final_interview_ai_evaluation_finished",
            "Final scorecard provider request finished",
            duration_ms=round((time.monotonic() - final_ai_started) * 1000),
            question_count=len(qa_pairs),
            answer_characters=sum(len(pair.get("answer") or "") for pair in qa_pairs),
            provider="openai",
            model=getattr(groq_client, "EVAL_MODEL", "configured-evaluator"),
        )
    except Exception:
        log(
            logging.ERROR,
            "final_interview_evaluation_failed",
            "Final interview evaluation failed",
            duration_ms=round((time.monotonic() - final_ai_started) * 1000) if "final_ai_started" in locals() else None,
            question_count=len(qa_pairs),
            answer_characters=sum(len(pair.get("answer") or "") for pair in qa_pairs),
            provider="openai",
            model=getattr(groq_client, "EVAL_MODEL", "configured-evaluator"),
            difficulty=interview_row.get("difficulty"),
            camera_frames_in_evaluation=0,
            exc_info=True,
        )
        return _provisional_report_response(
            interview_row, interview_id, rows,
            "The full AI evaluation could not be completed yet.",
        )

    _apply_unanswered_score_adjustment(result, rows)
    scoring.align_scores_with_marks(result, total_marks, max_marks)
    avg_time = int(sum(r["time_taken_sec"] or 0 for r in rows) / max(len(rows), 1))

    if role_breakdown:
        result["strengths"] = json.dumps([
            f"Strong: {subject}" for subject in role_breakdown["strong_subjects"]
        ] or ["Continue building confidence across the role subjects."])
        result["weaknesses"] = json.dumps([
            f"Weak: {subject}" for subject in role_breakdown["weak_subjects"]
        ] + [
            f"Not assessed: {subject}"
            for subject in role_breakdown.get("not_assessed_subjects", [])
        ] or ["No weak role subjects were identified in this session."])

    try:
        integrity = finalize_open_focus_events(interview_id)
    except Exception:
        log(logging.WARNING, "final_interview_focus_finalize_failed",
            "Could not finalize optional focus telemetry", exc_info=True)
        integrity = {}

    report_save_started = time.monotonic()
    try:
        db.query(
            """UPDATE interviews SET
             status='completed', ended_at = NOW(),
             overall_score=%s, technical_accuracy=%s, communication_clarity=%s,
             confidence=%s, avg_time_taken_sec=%s,
             strengths=%s, weaknesses=%s, feedback=%s
           WHERE id = %s""",
        (
            result["overall_score"], result["technical_accuracy"],
            result["communication_clarity"], result["confidence"], avg_time,
            result["strengths"], result["weaknesses"], result["feedback"],
            interview_id,
        ),
        )
    except Exception:
        log(logging.ERROR, "final_interview_report_persistence_failed",
            "Could not persist the final AI report; returning provisional scores",
            exc_info=True, interview_id=interview_id,
            student_id=interview_row.get("student_id"))
        return _provisional_report_response(
            interview_row, interview_id, rows,
            "The final report could not be saved yet.",
        )
    log(
        logging.INFO,
        "final_interview_report_persisted",
        "Final interview report persisted",
        db_save_ms=round((time.monotonic() - report_save_started) * 1000),
        total_duration_ms=round((time.monotonic() - request_started) * 1000),
        question_count=sum(1 for row in rows if not row.get("is_followup")),
        answer_characters=answer_characters,
    )
    try:
        dashboard_cache.invalidate(interview_row["student_id"])
    except Exception:
        log(logging.WARNING, "final_interview_dashboard_cache_invalidation_failed",
            "Could not invalidate the dashboard cache after report persistence", exc_info=True)

    # Emit a one-line token budget summary immediately after the completion
    # write.  Usage rows may be absent for calls that failed before a provider
    # response was received, so this diagnostic must never block the report.
    try:
        usage_rows, _ = db.query(
            """SELECT request_type, COALESCE(SUM(total_tokens), 0) AS total_tokens
               FROM ai_usage_records
               WHERE interview_id = %s
               GROUP BY request_type""",
            (interview_id,), fetch=True,
        )
        usage_by_type = {
            row["request_type"]: int(row["total_tokens"] or 0)
            for row in (usage_rows or [])
        }
        generation_tokens = sum(
            usage_by_type.get(kind, 0)
            for kind in (
                "initial_question_generation",
                "next_question_generation",
                "followup_generation",
            )
        )
        evaluation_tokens = usage_by_type.get("answer_evaluation", 0) + usage_by_type.get("answer_evaluation_batch", 0)
        scorecard_tokens = usage_by_type.get("final_interview_evaluation", 0)
        transcription_tokens = usage_by_type.get("audio_transcription", 0)
        total_tokens = sum(usage_by_type.values())
        log(
            logging.INFO,
            "interview_token_usage_summary",
            (
                f"Interview {interview_id} total tokens: {total_tokens} "
                f"(generation: {generation_tokens}, evaluation: {evaluation_tokens}, "
                f"scorecard: {scorecard_tokens}, transcription: {transcription_tokens})"
            ),
            total_tokens=total_tokens,
            generation_tokens=generation_tokens,
            evaluation_tokens=evaluation_tokens,
            scorecard_tokens=scorecard_tokens,
            transcription_tokens=transcription_tokens,
            web_search_tokens=usage_by_type.get("web_search", 0),
        )
    except Exception:
        log(
            logging.WARNING,
            "interview_token_usage_summary_failed",
            "Could not calculate the post-completion token usage summary",
            exc_info=True,
        )

    result["question_results"] = rows
    result["interview_id"] = interview_id
    result["round_type"] = interview_row["round_type"]
    result["interview_mode"] = interview_row.get("interview_mode", "course")
    result["role_name"] = interview_row.get("role_name")
    result["subject_breakdown"] = role_breakdown
    result["scorecard"] = scorecard
    result["status_counts"] = scoring.summarize_scorecard_counts(scorecard)
    result["total_marks"] = total_marks
    result["max_marks"] = max_marks
    result["proctoring_note"] = (
        "Camera and integrity observations are handled separately and are not part of the interview answer score."
    )
    result.update(integrity)
    # Long-term memory for later (conversational) interviews; background, never fails the report.
    try:
        interview_memory.remember_report(interview_row["student_id"], interview_row, result)
    except Exception:
        log(logging.WARNING, "interview_memory_report_failed", "Could not add the report to memory", exc_info=True)
    return jsonify(result)


@interviews_bp.route("/interviews/<int:interview_id>/report-pdf", methods=["GET"])
def interview_report_pdf(interview_id):
    """Render a completed interview report as a downloadable PDF."""
    interview, _ = db.query(
        """SELECT i.*, s.name AS student_name
           FROM interviews i JOIN students s ON s.id = i.student_id
           WHERE i.id = %s""",
        (interview_id,), fetchone=True,
    )
    if not interview:
        return jsonify({"error": "Interview not found."}), 404
    if interview.get("status") != "completed" or interview.get("overall_score") is None:
        return jsonify({"error": "A PDF report is available only after interview completion."}), 400
    rows, _ = db.query(
        """SELECT question_order, question, answer, verdict, verdict_reason, ideal_answer,
                  is_followup, timed_out, processing_status FROM interview_details WHERE interview_id = %s
           ORDER BY question_order, id""",
        (interview_id,), fetch=True,
    )
    scorecard, total_marks, max_marks = scoring.build_scorecard(rows)
    pdf = generate_interview_report_pdf(interview, scorecard, total_marks, max_marks)
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", f"{interview.get('student_name')}_{interview.get('role_name') or interview.get('subject')}").strip("_") or "interview"
    return send_file(io.BytesIO(pdf), mimetype="application/pdf", as_attachment=True, download_name=f"Interview_Report_{safe}_{interview_id}.pdf")


@interviews_bp.route("/exit_interview", methods=["POST"])
def exit_interview():
    data = request.get_json(silent=True) or {}
    interview_id = positive_int(data.get("interview_id"), "interview_id")
    set_log_context(interview_id=interview_id)
    question_order = (
        positive_int(data["question_order"], "question_order")
        if data.get("question_order") is not None
        else None
    )
    answer = text(data.get("answer"), "answer", max_length=20000)
    time_taken_sec = bounded_int(
        data.get("time_taken_sec", 0), "time_taken_sec", 0, 600
    )

    interview, _ = db.query(
        "SELECT id, status FROM interviews WHERE id = %s",
        (interview_id,),
        fetchone=True,
    )
    if not interview:
        return jsonify({"error": "Interview not found."}), 404

    transition = exit_transition(interview["status"])
    if transition == "already_exited":
        return jsonify({
            "interview_id": interview_id,
            "status": "exited",
            "already_exited": True,
            "message": "This interview was already exited.",
        })
    if transition == "not_exit_eligible":
        return jsonify({
            "error": "A completed interview cannot be exited.",
            "interview_id": interview_id,
            "status": interview["status"],
        }), 409

    if question_order and answer:
        db.query(
            """UPDATE interview_details
               SET answer = %s, time_taken_sec = %s
               WHERE interview_id = %s AND question_order = %s AND answer IS NULL""",
            (answer, time_taken_sec, interview_id, question_order),
        )

    rows, _ = db.query(
        "SELECT COUNT(*) AS completed_count FROM interview_details WHERE interview_id = %s AND answer IS NOT NULL",
        (interview_id,), fetchone=True,
    )

    finalize_open_focus_events(interview_id)

    affected = db.execute_update(
        """UPDATE interviews
           SET status='exited', ended_at = NOW()
           WHERE id = %s AND status='in_progress'""",
        (interview_id,),
    )

    if affected != 1:
        latest, _ = db.query(
            "SELECT status FROM interviews WHERE id = %s",
            (interview_id,),
            fetchone=True,
        )
        return jsonify({
            "error": "The interview state changed before it could be exited.",
            "interview_id": interview_id,
            "status": latest["status"] if latest else "not_found",
        }), 409

    return jsonify({
        "interview_id": interview_id,
        "status": "exited",
        "completed_question_count": rows["completed_count"],
        **(_score_answered_on_exit(interview_id) if rows["completed_count"] else {}),
    })


def _score_answered_on_exit(interview_id):
    """Grade the questions answered before an exit with the same batch
    evaluator as a finished interview, so leaving early still shows a score
    for what was answered. Unanswered questions are not scored. A grading
    failure never blocks the exit; the learner just gets no score."""
    interview_row, _ = db.query("SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True)
    rows, _ = db.query(
        """SELECT question_order, id, question, answer, time_taken_sec, is_followup,
                  answer_audio_path, verdict, verdict_reason, ideal_answer, subject_tag,
                  timed_out, processing_status
           FROM interview_details
           WHERE interview_id = %s
           ORDER BY question_order, id""",
        (interview_id,), fetch=True,
    )
    if not interview_row or not isinstance(rows, list):
        return {}
    answered = [
        dict(row) for row in rows
        if not row.get("is_followup") and row.get("answer") is not None and not row.get("timed_out")
    ]
    if not answered:
        return {}
    pending = [row for row in answered if row.get("verdict") is None]
    if pending:
        evaluations, evaluation_error = _batch_evaluations_or_error(interview_row, interview_id, pending)
        if evaluation_error:
            return {"score_unavailable": True}
        by_id = {int(item["question_id"]): item for item in evaluations}
        for row in pending:
            item = by_id[int(row["id"])]
            db.query(
                "UPDATE interview_details SET verdict=%s, verdict_reason=%s, ideal_answer=%s, processing_status='evaluated' WHERE id=%s",
                (item["verdict"], item.get("reason"), item.get("ideal_answer"), row["id"]),
            )
            row.update(verdict=item["verdict"], verdict_reason=item.get("reason"), ideal_answer=item.get("ideal_answer"))
    scorecard, total_marks, max_marks = scoring.build_scorecard(answered)
    return {"scorecard": scorecard, "total_marks": total_marks, "max_marks": max_marks}


@interviews_bp.route("/active_interview/<int:student_id>", methods=["GET"])
def active_interview(student_id):
    payload = active_interview_payload(student_id)
    if not payload:
        return jsonify({"active": False})
    # Without a question to show (active: false) the interview is waiting for its
    # report or its next question: a normal state, which the page and Boss resume.
    return jsonify(payload)


@interviews_bp.route(
    "/interviews/<int:interview_id>/focus-events", methods=["POST"]
)
def record_focus_event(interview_id):
    """Open or close one idempotent, server-timed focus-loss episode."""
    data = request.get_json(silent=True) or {}
    event_uuid = text(
        data.get("event_uuid"), "event_uuid", required=True, max_length=36
    ).lower()
    try:
        event_uuid = str(UUID(event_uuid))
    except (ValueError, AttributeError):
        raise ValidationError("event_uuid must be a valid UUID.")

    action = text(
        data.get("action"), "action", required=True, max_length=20
    ).lower()
    if action not in {"left", "returned"}:
        raise ValidationError("action must be left or returned.")
    set_log_context(interview_id=interview_id)

    if action == "left":
        source = text(
            data.get("source"), "source", required=True, max_length=20
        ).lower()
        if source not in {"visibility", "window_blur"}:
            raise ValidationError(
                "source must be visibility or window_blur."
            )
        db.query(
            """INSERT IGNORE INTO interview_focus_events
                 (event_uuid, interview_id, event_source, left_at)
               SELECT %s, id, %s, NOW(6)
               FROM interviews
               WHERE id = %s AND status = 'in_progress'""",
            (event_uuid, source, interview_id),
        )
    else:
        db.query(
            """UPDATE interview_focus_events e
               JOIN interviews i ON i.id = e.interview_id
               SET e.returned_at = NOW(6),
                   e.away_seconds = GREATEST(
                     0, TIMESTAMPDIFF(SECOND, e.left_at, NOW(6))
                   )
               WHERE e.event_uuid = %s AND e.interview_id = %s
                 AND e.returned_at IS NULL
                 AND i.status = 'in_progress'""",
            (event_uuid, interview_id),
        )

    event, _ = db.query(
        """SELECT e.id, e.returned_at, e.away_seconds, i.status
           FROM interview_focus_events e
           JOIN interviews i ON i.id = e.interview_id
           WHERE e.event_uuid = %s AND e.interview_id = %s""",
        (event_uuid, interview_id),
        fetchone=True,
    )
    if not event:
        interview, _ = db.query(
            "SELECT status FROM interviews WHERE id = %s",
            (interview_id,),
            fetchone=True,
        )
        if not interview:
            return jsonify({"error": "Interview not found."}), 404
        return jsonify({
            "error": "Focus events can only be recorded for an active interview."
        }), 409

    return jsonify({
        "interview_id": interview_id,
        "event_uuid": event_uuid,
        "event_open": event["returned_at"] is None,
        "away_seconds": event["away_seconds"],
        **focus_summary(interview_id),
    })
