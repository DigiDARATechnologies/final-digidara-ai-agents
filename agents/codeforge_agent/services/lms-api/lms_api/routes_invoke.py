"""Common Strategy F contract (`POST /api/invoke`) used by the
registry-resolved orchestrator gateway.

The orchestrator gateway forwards only Content-Type + the raw request body —
it never signs anything — so this cannot reuse require_service/require_student,
which demand the X-CodeForge-* HMAC envelope on every request. Instead every
action (other than health/ensure_session) requires an unguessable, revocable,
expiring `sessionToken` carried in the JSON payload, validated exactly the
way require_student validates the X-CodeForge-Session header
(repository.student_for_session). The pre-existing /api/auth/* and
/api/coding/* routes, and their HMAC requirement, are completely untouched.
"""

from flask import Blueprint, current_app, jsonify, request

from . import tutor_policy
from .errors import ApiError
from .readiness import build_student_summary
from .repository import technology_level
from .role_periods import clean_periods, in_periods

invoke_bp = Blueprint("invoke", __name__)


def repo():
    return current_app.extensions["repository"]


def _student_from_payload(payload):
    token = payload.get("sessionToken")
    if not isinstance(token, str) or not token:
        raise ApiError("Authentication is required.", 401, "unauthenticated")
    student = repo().student_for_session(token)
    if not student:
        raise ApiError("Your session has expired. Please sign in again.", 401, "invalid_session")
    if not student["is_active"]:
        raise ApiError("This student account is inactive.", 403, "inactive_student")
    return student


LEVEL_DIFFICULTY = {"easy": "Easy", "medium": "Medium", "hard": "Hard"}
LEVEL_NAME = {"Easy": "Beginner", "Medium": "Medium", "Hard": "Hard"}
DIFFICULTY_RANK = {"Easy": 0, "Medium": 1, "Hard": 2}


def _level_difficulty(body):
    """The learner's level here as a problem difficulty (Easy/Medium/Hard),
    from the gateway's signed `learner` context; None without one."""
    learner = body.get("learner")
    value = learner.get("difficulty") if isinstance(learner, dict) else None
    return LEVEL_DIFFICULTY.get(str(value or "").strip().lower())


ASSESSMENT_MINUTES = 75


def _is_professional(body, student_id, technology_slug):
    """Professional assessments in a technology open at the Professional
    Coding level, or once every practice problem of that technology is solved
    (a newer technology such as NumPy opens on its own progress)."""
    learner = body.get("learner")
    if isinstance(learner, dict) and str(learner.get("level") or "").lower() == "professional":
        return True
    return bool(technology_slug) and repo().technology_level_by_slug(student_id, technology_slug) == "Professional"


def _assessment_gate(student, problem):
    """Professional content runs only inside the learner's own running
    assessment. Returns that assessment item (or None for practice problems
    outside an assessment)."""
    item = repo().assessment_item_for(student["id"], problem["id"])
    if problem.get("track") == "professional" and item is None:
        raise ApiError("This problem is part of a Professional assessment and opens only during your attempt.", 403, "assessment_only")
    return item


def _locked(level, difficulty):
    """A level above the learner's is locked; finished lower levels stay open."""
    return bool(level and difficulty) and DIFFICULTY_RANK.get(str(difficulty).capitalize(), 0) > DIFFICULTY_RANK[level]


def _open_level(level, own_level):
    """The higher of the learner's Coding level and what they opened in this
    technology by solving all of its problems below (own_level: Easy, Medium,
    Hard or Professional, see repository.technology_level)."""
    own = "Hard" if own_level == "Professional" else own_level
    if not level or own not in DIFFICULTY_RANK:
        return level
    return own if DIFFICULTY_RANK[own] > DIFFICULTY_RANK[level] else level


def _require_level(body, difficulty, student_id, technology_id):
    level = _level_difficulty(body)
    if not _locked(level, difficulty):
        return
    own = technology_level(repo().technology_counts(student_id, technology_id))
    if _locked(_open_level(level, own), difficulty):
        raise ApiError(
            f"{difficulty} problems are locked. Your Coding level is {LEVEL_NAME[level]}: solve every "
            f"{level} problem of this language to unlock the next level.",
            403, "level_locked",
        )


def _int(value, field):
    if isinstance(value, bool):
        raise ApiError(f"{field} is invalid.", 400, "invalid_parameter")
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ApiError(f"{field} is invalid.", 400, "invalid_parameter") from None


# Levels whose practice runs only under camera proctoring (every
# Professional assessment is proctored, whatever the level).
PROCTORED_LEVELS = ("hard", "professional")


def _proctoring(body):
    """The proctored session the gateway verified for this call: its status
    and what it watches ("practice:..." or "assessment:<id>"). None without."""
    value = body.get("proctoring")
    return value if isinstance(value, dict) else None


def _settle_proctoring(body, student_id):
    """An assessment whose proctored session was ended by too many warnings
    closes at once as not passed, on the first call that brings the news."""
    proctoring = _proctoring(body)
    if not proctoring or proctoring.get("status") != "terminated":
        return
    ref = str(proctoring.get("ref") or "")
    if ref.startswith("assessment:") and ref[len("assessment:"):].isdigit():
        repo().terminate_assessment(student_id, int(ref[len("assessment:"):]))


def _require_proctoring(body, assessment_id=None, difficulty=None):
    """Hard/Professional practice and every assessment need an active
    proctored session watching them: the practice sitting, or this attempt.
    Practice follows the problem's level when it is below the learner's
    (tutor_policy.practice_level): a Hard or Professional learner going back
    to Easy or Medium problems practises them without the camera."""
    if not current_app.config.get("CODING_PROCTORING_ENABLED", True):
        return
    if assessment_id is None:
        learner = body.get("learner")
        level = str(learner.get("level") or "").lower() if isinstance(learner, dict) else ""
        if tutor_policy.practice_level(level, difficulty) not in PROCTORED_LEVELS:
            return
        expected = None
    else:
        expected = f"assessment:{assessment_id}"
    proctoring = _proctoring(body)
    ref = str((proctoring or {}).get("ref") or "")
    if not proctoring or (ref != expected if expected else not ref.startswith("practice:")):
        raise ApiError("This is a proctored test: turn on your camera to start.", 403, "proctoring_required")
    if proctoring.get("status") == "terminated":
        raise ApiError("This test ended after too many proctoring warnings. Start a new test.", 403, "proctoring_terminated")
    if proctoring.get("status") != "active":
        raise ApiError("This proctored test has ended. Start a new test.", 403, "proctoring_required")


@invoke_bp.post("/api/invoke")
def invoke():
    if not current_app.config["CODING_PRACTICE_ENABLED"]:
        raise ApiError("Coding Practice is currently unavailable.", 404, "feature_disabled")

    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ApiError("A JSON request body is required.", 400, "invalid_json")
    action = body.get("action")
    payload = body.get("payload")
    if not isinstance(payload, dict):
        payload = {}

    if action == "health":
        return jsonify({"status": "ok", "agent_name": "codeforge_agent"})

    if action == "ensure_session":
        if not str(request.headers.get("X-DigiDARA-User-Id") or "").strip():
            raise ApiError("Verified SkillDARA identity is required.", 401, "unverified_identity")
        name = str(payload.get("name", "")).strip()
        email = str(payload.get("email", "")).strip().lower()
        if not name or not email:
            raise ApiError("name and email are required.", 400, "invalid_parameter")
        student, token, expires_at = repo().ensure_session(f"digidara:{email}", email, name)
        return jsonify({"student": student, "sessionToken": token, "expiresAt": expires_at})

    if action == "usage_summary":
        # Scoped to the verified SkillDARA identity the orchestrator gateway
        # forwards via X-DigiDARA-User-Id — no session required, same as
        # health/ensure_session above.
        return jsonify(repo().get_llm_usage_summary(request.headers.get("X-DigiDARA-User-Id")))

    if action == "get_student_summary":
        # Phase 2 readiness. The orchestrator gateway overwrites payload.email
        # with the verified account's own address for this action and sends
        # the verified identity header; without that header there is no one
        # to report on.
        if not str(request.headers.get("X-DigiDARA-User-Id") or "").strip():
            raise ApiError("Verified SkillDARA identity is required.", 401, "unverified_identity")
        email = str(payload.get("email", "")).strip().lower()
        rows = repo().student_problem_rows(email) if email else []
        # After a target-role change, only problems worked on for this role count.
        periods = clean_periods(payload.get("periods"))
        rows = [row for row in rows if in_periods(row.get("updated_at"), periods)]
        totals = repo().problem_totals(email) if rows else {}
        passed = [row for row in (repo().passed_assessments(email) if email else []) if in_periods(row.get("finished_at"), periods)]
        return jsonify(build_student_summary(rows, totals, payload.get("difficulty"), passed))

    if action == "proctoring_check":
        # The orchestrator tells the agent the moment a proctored session ends
        # (the learner's browser may never call again). Identity comes from
        # the gateway, which overwrites payload.email with the verified one.
        if not str(request.headers.get("X-DigiDARA-User-Id") or "").strip():
            raise ApiError("Verified SkillDARA identity is required.", 401, "unverified_identity")
        email = str(payload.get("email", "")).strip().lower()
        student_id = repo().student_id_by_email(email) if email else None
        if student_id is not None:
            _settle_proctoring(body, student_id)
        return jsonify({"checked": student_id is not None})

    if action == "list_languages":
        # Static reference data from Judge0 itself — no session required.
        languages = current_app.extensions["evaluation"].judge.languages()
        return jsonify({"languages": languages})

    if action == "run_playground":
        source_code = payload.get("sourceCode")
        language_id = payload.get("languageId")
        stdin_text = payload.get("stdin") or ""
        if not isinstance(source_code, str) or not source_code.strip() or len(source_code) > 50000:
            raise ApiError("Source code must contain 1 to 50,000 characters.", 400, "invalid_source")
        if not isinstance(language_id, int):
            raise ApiError("languageId is required.", 400, "invalid_parameter")
        result = current_app.extensions["evaluation"].judge.execute(
            source_code, language_id, stdin_text, expected_output=None
        )
        return jsonify(result)
    # Every remaining action requires a real, previously-issued session.
    student = _student_from_payload(payload)
    _settle_proctoring(body, student["id"])

    if action == "dashboard":
        data = repo().dashboard(student["id"])
        return jsonify({"student": student, **data, "progress": repo().progress_summary(student["id"])})

    if action == "list_courses":
        return jsonify({"courses": repo().list_courses(student["id"])})

    if action == "list_technologies":
        selected, technologies = repo().list_technologies(payload.get("course_slug"))
        return jsonify({
            "course": selected,
            "technologies": technologies,
            "continue": repo().continue_destination(student["id"]),
        })

    if action == "list_topics":
        selected_course, selected_technology, items = repo().list_topics(
            payload.get("course_slug"), payload.get("technology_slug"), student["id"]
        )
        return jsonify({"course": selected_course, "technology": selected_technology, "topics": items})

    if action == "list_problems":
        selected_course, selected_technology, selected_topic, items = repo().list_problems(
            student["id"], payload.get("course_slug"), payload.get("technology_slug"), payload.get("topic_slug")
        )
        return jsonify({
            "course": selected_course,
            "technology": selected_technology,
            "topic": selected_topic,
            "problems": items,
        })

    if action == "assessment_overview":
        overview = repo().assessment_overview(student["id"], payload.get("technology_slug"))
        overview.update({"eligible": _is_professional(body, student["id"], payload.get("technology_slug")),
                         "minutes": ASSESSMENT_MINUTES})
        return jsonify(overview)

    if action == "start_assessment":
        if not _is_professional(body, student["id"], payload.get("technology_slug")):
            raise ApiError("Professional assessments open at the Professional level: solve every Hard problem of this language first.", 403, "level_locked")
        return jsonify({"assessment": repo().start_assessment(student["id"], payload.get("technology_slug"), ASSESSMENT_MINUTES)}), 201

    if action == "assessment_problem":
        assessment_id = _int(payload.get("assessment_id"), "assessment_id")
        _require_proctoring(body, assessment_id)
        problem = repo().assessment_problem(student["id"], assessment_id, _int(payload.get("position"), "position"))
        return jsonify({"problem": problem})

    if action == "finish_assessment":
        return jsonify({"assessment": repo().finish_assessment(student["id"], _int(payload.get("assessment_id"), "assessment_id"))})

    if action == "problem_set":
        level = _level_difficulty(body) or "Easy"
        languages, selected, course_slug, problems = repo().problem_set(
            student["id"], payload.get("technology_slug"), payload.get("course_slug") or None)
        current = next((lang for lang in languages if lang["slug"] == selected), None)
        level = _open_level(level, technology_level(current["counts"]) if current else None)
        for problem in problems:
            problem["locked"] = _locked(level, problem["difficulty"])
        return jsonify({"level": level, "level_name": LEVEL_NAME[level], "languages": languages,
                        "technology_slug": selected, "course_slug": course_slug, "problems": problems})

    if action == "list_level_problems":
        difficulty = _level_difficulty(body) or LEVEL_DIFFICULTY.get(str(payload.get("difficulty") or "").lower()) or "Easy"
        selected_course, selected_technology, items = repo().list_level_problems(
            student["id"], payload.get("course_slug"), payload.get("technology_slug"), difficulty
        )
        return jsonify({"course": selected_course, "technology": selected_technology, "difficulty": difficulty, "problems": items})

    if action == "get_problem":
        selected_course, selected_technology, selected_topic, selected_problem = repo().get_problem(
            student["id"],
            payload.get("course_slug"),
            payload.get("technology_slug"),
            payload.get("topic_slug"),
            payload.get("problem_slug"),
        )
        _require_level(body, selected_problem.get("difficulty"), student["id"], selected_technology["id"])
        return jsonify({
            "course": selected_course,
            "technology": selected_technology,
            "topic": selected_topic,
            "problem": selected_problem,
        })

    if action in ("run_problem", "submit_problem"):
        problem_id = _int(payload.get("problem_id"), "problem_id")
        problem = repo().problem_for_evaluation(student["id"], problem_id)
        item = _assessment_gate(student, problem)
        if item is None:
            _require_level(body, problem.get("difficulty"), student["id"], problem.get("technology_id"))
        _require_proctoring(body, item["assessment_id"] if item else None, problem.get("difficulty"))
        mode = "run" if action == "run_problem" else "submit"
        outcome = current_app.extensions["evaluation"].evaluate(
            student["id"], problem_id, payload.get("sourceCode"), mode
        )
        if item is not None and mode == "submit":
            repo().record_assessment_score(item["assessment_id"], item["position"], outcome.get("score", 0))
        return jsonify(outcome), 201

    if action == "submit_mcq_answer":
        problem_id = _int(payload.get("problem_id"), "problem_id")
        problem = repo().problem_for_evaluation(student["id"], problem_id)
        item = _assessment_gate(student, problem)
        if item is None:
            _require_level(body, problem.get("difficulty"), student["id"], problem.get("technology_id"))
        _require_proctoring(body, item["assessment_id"] if item else None, problem.get("difficulty"))
        selected_key = payload.get("selectedKey")
        if not isinstance(selected_key, str) or not selected_key:
            raise ApiError("selectedKey is required.", 400, "invalid_parameter")
        outcome = repo().submit_mcq_answer(student["id"], problem_id, selected_key)
        if item is not None:
            # In an assessment only the first answer counts (no trying every option).
            if not repo().record_mcq_assessment_answer(item["assessment_id"], item["position"], outcome.get("score", 0)):
                raise ApiError("You have already answered this question.", 409, "already_answered")
        return jsonify(outcome), 201

    if action == "run_playground":
        source_code = payload.get("sourceCode")
        language_id = payload.get("languageId")
        stdin_text = payload.get("stdin") or ""
        if not isinstance(source_code, str) or not source_code.strip() or len(source_code) > 50000:
            raise ApiError("Source code must contain 1 to 50,000 characters.", 400, "invalid_source")
        if not isinstance(language_id, int):
            raise ApiError("languageId is required.", 400, "invalid_parameter")
        result = current_app.extensions["evaluation"].judge.execute(
            source_code, language_id, stdin_text, expected_output=None
        )
        return jsonify(result)

    if action == "tutor":
        problem_id = _int(payload.get("problem_id"), "problem_id")
        submission_id = payload.get("submissionId")
        hint_level = payload.get("hintLevel", 2)
        if not isinstance(submission_id, int) or not isinstance(hint_level, int) or not 1 <= hint_level <= 3:
            raise ApiError("Tutor request is invalid.", 400, "invalid_tutor_request")
        problem_row = repo().problem_for_evaluation(student["id"], problem_id)
        # An assessment is your own work: no tutor until it is over.
        if problem_row.get("track") == "professional" or repo().assessment_item_for(student["id"], problem_id) is not None:
            raise ApiError("The AI tutor is off during a Professional assessment.", 403, "assessment_no_tutor")
        submission = repo().get_submission(student["id"], problem_id, submission_id)
        guidance = current_app.extensions["tutor"].explain(problem_row, submission, hint_level)
        # The older one-shot explanation keeps to the same level rules as
        # tutor_chat: no step-by-step workflow and no code at Hard/Professional.
        policy = _practice_policy(body, problem_row)
        guidance = {**guidance, "workflow": guidance.get("workflow", []) if policy.steps else [],
                    "explanation": tutor_policy.prose(policy, guidance.get("explanation"), 1200),
                    "nextAction": tutor_policy.prose(policy, guidance.get("nextAction"), 300)}
        repo().save_tutor_interaction(
            student["id"], problem_id, submission_id, guidance["errorCategory"], guidance["explanation"]
        )
        return jsonify({"guidance": guidance})

    if action in ("tutor_chat", "tutor_history"):
        problem_id = _int(payload.get("problem_id"), "problem_id")
        problem = _tutor_problem(body, student, problem_id)
        policy = _practice_policy(body, problem)
        state = repo().tutor_state(student["id"], problem_id)
        latest = repo().latest_submission(student["id"], problem_id)
        ran_since = _ran_since_last_hint(state, latest)
        if action == "tutor_history":
            return jsonify({"messages": repo().tutor_history(student["id"], problem_id),
                            "policy": _tutor_view(policy, state["max_hint"], state["replies_today"], ran_since)})

        kind = payload.get("kind", "hint")
        if kind not in ("hint", "question"):
            raise ApiError("kind must be hint or question.", 400, "invalid_parameter")
        question = payload.get("question")
        if kind == "question":
            if not isinstance(question, str) or not question.strip() or len(question) > 1000:
                raise ApiError("Your question must contain 1 to 1,000 characters.", 400, "invalid_question")
            question = question.strip()
        else:
            question = None
        source_code = payload.get("sourceCode")
        if source_code is not None and (not isinstance(source_code, str) or len(source_code) > 50000):
            raise ApiError("Source code must contain at most 50,000 characters.", 400, "invalid_source")
        if state["replies_today"] >= tutor_policy.DAILY_REPLY_LIMIT:
            raise ApiError("You have used today's tutor help for this problem. Keep trying -- it opens again tomorrow.",
                           429, "tutor_daily_limit")
        decision = tutor_policy.allowed_hint(policy, kind, state["max_hint"], ran_since)
        if decision.needs_run:
            raise ApiError("Try the last hint first: run your code, then ask for the next hint.", 409, "run_needed")

        history = [{"role": m["role"], "text": m["content"].get("text") or m["content"].get("message") or ""}
                   for m in repo().tutor_history(student["id"], problem_id, limit=8)]
        reply = current_app.extensions["tutor"].coach(problem, policy, decision.hint_level, kind, question,
                                                      source_code, latest, history)
        repo().save_tutor_exchange(student["id"], problem_id, policy.level, kind, decision.hint_level,
                                   question or "Next hint", reply, latest["id"] if latest else None)
        given = max(state["max_hint"], decision.hint_level) if kind == "hint" else state["max_hint"]
        return jsonify({
            "reply": reply,
            "atLimit": decision.at_limit,
            # A new hint has just seen the latest run, so the next rung waits for another run.
            "policy": _tutor_view(policy, given, state["replies_today"] + 1, ran_since and kind == "question"),
        })

    raise ApiError(f"Unknown action: {action!r}", 400, "unknown_action")


def _tutor_problem(body, student, problem_id):
    """A coding problem the learner may get tutor help on right now."""
    problem = repo().problem_for_evaluation(student["id"], problem_id)
    if problem.get("question_type") == "mcq":
        raise ApiError("The AI tutor helps with coding problems, not multiple-choice questions.", 409, "tutor_unavailable")
    # An assessment is your own work: no tutor until it is over.
    if problem.get("track") == "professional" or repo().assessment_item_for(student["id"], problem_id) is not None:
        raise ApiError("The AI tutor is off during a Professional assessment.", 403, "assessment_no_tutor")
    _require_level(body, problem.get("difficulty"), student["id"], problem.get("technology_id"))
    return problem


def _practice_policy(body, problem):
    """The tutor rules for this practice problem: the learner's level, or the
    problem's level when it is below the learner's own practice
    (tutor_policy.practice_level). Without a signed level the tutor stays on
    its strict default whatever the problem."""
    level = tutor_policy.signed_level(body)
    if level is None:
        return tutor_policy.policy_for(tutor_policy.DEFAULT_LEVEL)
    return tutor_policy.policy_for(tutor_policy.practice_level(level, problem.get("difficulty")))


def _ran_since_last_hint(state, latest):
    """Whether the learner has run their code since the last hint they got."""
    if latest is None:
        return False
    return not state["has_hint"] or latest["id"] != state["last_hint_submission_id"]


def _tutor_view(policy, given, replies_today, ran_since):
    reached = policy.reached(given)
    next_hint = tutor_policy.allowed_hint(policy, "hint", given, ran_since)
    upcoming = policy.next_rung(reached)
    return {
        **tutor_policy.describe(policy),
        "hintsGiven": reached,
        "repliesLeftToday": max(0, tutor_policy.DAILY_REPLY_LIMIT - replies_today),
        # The next rung: available now, or waiting for a run of the code
        # (level None once the learner has every hint their level allows).
        "nextHint": {"available": upcoming is not None and not next_hint.needs_run,
                     "needsRun": upcoming is not None and next_hint.needs_run, "level": upcoming},
    }
