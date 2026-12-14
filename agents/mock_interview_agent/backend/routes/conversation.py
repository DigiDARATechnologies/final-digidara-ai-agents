"""Routes of the conversational interview (see services/conversation.py)."""
from __future__ import annotations

import logging

from flask import Blueprint, jsonify, request

import db
from http_context import log, set_log_context
from routes.answers import _submit_answer, issue_next_question_on_resume
from runtime_state import submission_locks
from services import conversation as convo
from services import interview_memory
from services.ai_usage import track_ai_usage
from validation import ValidationError, bounded_int, positive_int, text

conversation_bp = Blueprint("conversation", __name__)

TURN_KINDS = {"intro", "message", "timeout", "finish"}


def _main_rows(interview_id):
    rows, _ = db.query(
        """SELECT question_order, question, answer, verdict, timed_out
           FROM interview_details
           WHERE interview_id = %s AND is_followup = FALSE
           ORDER BY question_order, id""",
        (interview_id,), fetch=True,
    )
    return rows or []


def _is_open(row):
    return row.get("answer") is None and row.get("verdict") is None and not row.get("timed_out")


def _phase(interview, main_rows):
    current = next((row for row in main_rows if _is_open(row)), None)
    answered = sum(1 for row in main_rows if not _is_open(row))
    closing = current is None and answered >= int(interview["num_questions"])
    return current, closing


def _body(result):
    response, status = result if isinstance(result, tuple) else (result, 200)
    return response, status, (response.get_json(silent=True) or {})


@conversation_bp.route("/interview_turn", methods=["POST"])
def interview_turn():
    data = request.get_json(silent=True) or {}
    interview_id = positive_int(data.get("interview_id"), "interview_id")
    kind = (text(data.get("kind") or "message", "kind", max_length=20) or "message").lower()
    if kind not in TURN_KINDS:
        raise ValidationError("kind must be intro, message, timeout, or finish.")
    message = text(data.get("message"), "message", max_length=convo.MAX_ANSWER_CHARACTERS) or ""
    time_taken_sec = bounded_int(data.get("time_taken_sec", 0), "time_taken_sec", 0, 600)
    question_order = data.get("question_order")
    question_order = positive_int(question_order, "question_order") if question_order not in (None, "") else None
    set_log_context(interview_id=interview_id)
    with submission_locks.acquire((interview_id, "conversation")):
        return _turn(interview_id, kind, message.strip(), time_taken_sec, question_order)


@conversation_bp.route("/interview_messages/<int:interview_id>", methods=["GET"])
def interview_messages(interview_id):
    interview, _ = db.query("SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True)
    if not interview:
        return jsonify({"error": "Interview not found."}), 404
    current, closing = _phase(interview, _main_rows(interview_id))
    return jsonify({
        "interview_id": interview_id,
        "interview_style": interview.get("interview_style") or convo.STYLE_STANDARD,
        "phase": "closing" if closing else "question",
        "question_order": current["question_order"] if current else None,
        "messages": convo.public_messages(convo.interview_messages(interview_id)),
    })


def _turn(interview_id, kind, message, time_taken_sec, question_order):
    interview, _ = db.query("SELECT * FROM interviews WHERE id = %s", (interview_id,), fetchone=True)
    if not interview:
        return jsonify({"error": "Interview not found."}), 404
    if (interview.get("interview_style") or convo.STYLE_STANDARD) != convo.STYLE_CONVERSATIONAL:
        return jsonify({"error": "This interview is not a conversational interview."}), 409
    student_id = interview["student_id"]
    set_log_context(student_id=student_id)
    if interview["status"] != "in_progress":
        return jsonify({"interview_id": interview_id, "action": "done", "done": True, "reply": ""})

    student, _ = db.query("SELECT name FROM students WHERE id = %s", (student_id,), fetchone=True)
    name = (student or {}).get("name") or ""
    rows = convo.interview_messages(interview_id)
    main_rows = _main_rows(interview_id)
    current, closing = _phase(interview, main_rows)

    def usage():
        return track_ai_usage(student_id=student_id, interview_id=interview_id, request_type="interviewer_turn")

    if kind == "intro":
        return _intro(interview, name, rows, current, usage)

    if closing:
        return _closing(interview, name, rows, kind, message, usage)
    if kind == "finish":
        # "Exit interview" in a conversation: end here and score what was covered.
        return _wrap_up(interview, current, main_rows, rows, "", time_taken_sec, from_button=True)

    if current is None:
        # The next question was never issued (it failed, or the learner left
        # while it was being prepared): issue it now.
        last_order = max((row["question_order"] for row in main_rows), default=0)
        body, status = issue_next_question_on_resume(interview_id, last_order)
        if status == 200 and body.get("question"):
            convo.add_message(interview_id, "interviewer", "question", body["question"], body.get("question_order"))
            return jsonify({**body, "action": "next", "reply": ""})
        return jsonify(body), status

    order = current["question_order"]
    if question_order is not None and question_order < order:
        # This message was already handled and the interview moved on; the
        # reply was lost on the way back. Replay the step instead of treating
        # the message as an answer to the next question.
        return jsonify({
            "interview_id": interview_id, "action": "next", "reply": "", "done": False,
            "question": current["question"], "question_order": order,
            "total_questions": int(interview["num_questions"]),
        })
    replay = _replay(rows, order, message)
    if replay:
        return jsonify({"interview_id": interview_id, "question_order": order, "done": False, **replay})

    if kind == "timeout":
        has_answer = any(
            row["role"] == "candidate" and row["kind"] == "answer" and row.get("question_order") == order
            for row in rows
        )
        if has_answer:
            return _advance(interview, current, rows, convo.combined_answer(rows, order), None,
                            "No problem, let's move on.", time_taken_sec, timed_out=False)
        return _advance(interview, current, rows, "", None, "That's okay, let's move on.",
                        time_taken_sec, timed_out=True)

    if not message:
        raise ValidationError("message is required.")
    if convo.wants_wrap_up(message):
        return _wrap_up(interview, current, main_rows, rows, message, time_taken_sec)
    memories = interview_memory.recall(student_id, convo.memory_query(interview, current["question"], message), limit=5)
    with usage():
        decision = convo.interviewer_turn(interview, name, current["question"], rows, order, message, memories)
    if decision.get("fallback"):
        log(logging.WARNING, "interviewer_turn_fallback", "Interviewer AI unavailable; message saved as an answer")

    if decision["intent"] == "wrap_up":
        return _wrap_up(interview, current, main_rows, rows, message, time_taken_sec)

    if decision["decision"] in {"stay", "follow_up"}:
        candidate_kind = "answer" if decision["intent"] == "answer" else "candidate_question"
        convo.add_message(interview_id, "candidate", candidate_kind, message, order)
        convo.add_message(interview_id, "interviewer",
                          "follow_up" if decision["decision"] == "follow_up" else "clarification",
                          decision["reply"], order)
        return jsonify({
            "interview_id": interview_id, "question_order": order, "done": False,
            "action": decision["decision"], "reply": decision["reply"],
        })

    if decision["intent"] == "answer":
        combined = convo.combined_answer(rows, order, latest_answer=message)
        return _advance(interview, current, rows, combined, message, decision["reply"], time_taken_sec,
                        timed_out=False)
    # Moving on after a question about the answer: the message is not part of the answer.
    return _advance(interview, current, rows, convo.combined_answer(rows, order), message, decision["reply"],
                    time_taken_sec, timed_out=False, latest_kind="candidate_question")


def _wrap_up(interview, current, main_rows, rows, message, time_taken_sec, *, from_button=False):
    """The candidate asked to end now: the interview ends with the questions
    covered so far and is scored on the whole conversation. The planned
    question count becomes the number actually covered, so the report can be
    made; an asked but unanswered question is kept, marked skipped."""
    interview_id = interview["id"]
    if current is None:
        return jsonify({"error": "The next question is not ready yet."}), 409
    order = current["question_order"]
    covered = sum(1 for row in main_rows if not _is_open(row))
    has_answer = any(
        row["role"] == "candidate" and row["kind"] == "answer" and row.get("question_order") == order
        for row in rows
    )
    if not covered and not has_answer:
        if from_button:
            return jsonify({"error": "Nothing has been answered yet, so there is nothing to score.",
                            "nothing_answered": True}), 409
        convo.add_message(interview_id, "candidate", "candidate_question", message, order)
        convo.add_message(interview_id, "interviewer", "clarification", convo.WRAP_UP_NOTHING, order)
        return jsonify({"interview_id": interview_id, "question_order": order, "done": False,
                        "action": "stay", "reply": convo.WRAP_UP_NOTHING})

    db.query("UPDATE interviews SET num_questions = %s WHERE id = %s AND status = 'in_progress'",
             (covered + (1 if has_answer else 0), interview_id))
    if has_answer:
        # Saving this answer reaches the new question count, so no next question is issued.
        response, status, body = _body(_submit_answer({
            "interview_id": interview_id, "question_order": order,
            "answer": convo.combined_answer(rows, order),
            "time_taken_sec": time_taken_sec, "timed_out": False,
        }))
        if status != 200:
            return response, status
    else:
        db.query(
            """UPDATE interview_details
               SET processing_status = 'skipped',
                   verdict_reason = 'The interview was wrapped up before this question was answered.'
               WHERE id = (SELECT id FROM (SELECT id FROM interview_details
                           WHERE interview_id = %s AND question_order = %s AND is_followup = FALSE
                             AND answer IS NULL AND verdict IS NULL ORDER BY id LIMIT 1) AS open_row)""",
            (interview_id, order),
        )
    if message:
        convo.add_message(interview_id, "candidate", "wrap_up", message, order)
    convo.add_message(interview_id, "interviewer", "goodbye", convo.WRAP_UP_GOODBYE)
    return jsonify({"interview_id": interview_id, "action": "done", "done": True, "wrapped_up": True,
                    "reply": convo.WRAP_UP_GOODBYE})


def _replay(rows, order, message):
    """A retried message whose reply was already stored (stay / follow-up)."""
    if not message:
        return None
    this_question = [row for row in rows if row.get("question_order") == order]
    if len(this_question) < 2:
        return None
    candidate, reply = this_question[-2], this_question[-1]
    if (
        candidate["role"] == "candidate"
        and reply["role"] == "interviewer"
        and reply["kind"] in {"follow_up", "clarification"}
        and " ".join((candidate.get("content") or "").split()) == " ".join(message.split())
    ):
        return {"action": "follow_up" if reply["kind"] == "follow_up" else "stay", "reply": reply.get("content") or ""}
    return None


def _advance(interview, current, rows, answer, latest_message, reaction, time_taken_sec, *, timed_out,
             latest_kind="answer"):
    """Save the main question's whole answer and move to the next question,
    or to the closing questions after the last one."""
    interview_id = interview["id"]
    order = current["question_order"]
    response, status, body = _body(_submit_answer({
        "interview_id": interview_id,
        "question_order": order,
        "answer": answer,
        "time_taken_sec": time_taken_sec,
        "timed_out": timed_out,
    }))
    if status != 200:
        return response, status
    if latest_message:
        convo.add_message(interview_id, "candidate", latest_kind, latest_message, order)
    convo.add_message(interview_id, "interviewer", "reaction", reaction, order)
    if answer:
        interview_memory.remember(interview["student_id"], [
            {"role": "assistant", "content": current["question"]},
            {"role": "user", "content": answer},
        ])

    if body.get("done"):
        if body.get("daily_limit_reached") or body.get("message"):
            reply = " ".join(part for part in (reaction, body.get("message") or "") if part)
            return jsonify({**body, "action": "done", "reply": reply, "done": True})
        convo.add_message(interview_id, "interviewer", "closing", convo.CLOSING_INVITE)
        return jsonify({
            **body, "action": "closing", "reply": f"{reaction} {convo.CLOSING_INVITE}".strip(),
            "done": False, "closing": True,
        })
    if body.get("question"):
        convo.add_message(interview_id, "interviewer", "question", body["question"], body.get("question_order"))
    return jsonify({**body, "action": "next", "reply": reaction})


def _intro(interview, name, rows, current, usage):
    interview_id = interview["id"]
    base = {
        "interview_id": interview_id, "action": "intro", "done": False,
        "question": current["question"] if current else None,
        "question_order": current["question_order"] if current else None,
        "total_questions": int(interview["num_questions"]),
    }
    existing = next((row for row in rows if row["kind"] == "intro"), None)
    if existing:
        return jsonify({**base, "reply": existing.get("content") or ""})
    memories = interview_memory.recall(
        interview["student_id"],
        convo.memory_query(interview, "the candidate's background, strengths, weak topics and past interview results"),
    )
    with usage():
        greeting = convo.intro(interview, name, memories)
    convo.add_message(interview_id, "interviewer", "intro", greeting)
    if current:
        convo.add_message(interview_id, "interviewer", "question", current["question"], current["question_order"])
    return jsonify({**base, "reply": greeting})


def _closing(interview, name, rows, kind, message, usage):
    interview_id = interview["id"]
    if kind in {"finish", "timeout"} or (kind == "message" and not message):
        if not rows or rows[-1]["kind"] != "goodbye":
            convo.add_message(interview_id, "interviewer", "goodbye", convo.CLOSING_GOODBYE)
        return jsonify({"interview_id": interview_id, "action": "done", "done": True, "reply": convo.CLOSING_GOODBYE})
    used =sum(1 for row in rows if row["role"] == "candidate" and row["kind"] == "closing_question")
    with usage():
        result = convo.closing_turn(interview, name, rows, message, used)
    convo.add_message(interview_id, "candidate", "closing_question", message)
    convo.add_message(interview_id, "interviewer", "goodbye" if result["done"] else "closing_reply", result["reply"])
    return jsonify({
        "interview_id": interview_id, "action": "done" if result["done"] else "closing",
        "done": result["done"], "closing": not result["done"], "reply": result["reply"],
    })
