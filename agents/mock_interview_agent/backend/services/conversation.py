"""The conversational interview: a two-way chat on top of the planned questions.

A conversational interview keeps the standard interview's planned main
questions, batch scoring and report. On top of them it adds a real dialogue:

- the interviewer reacts to each answer and may ask up to MAX_FOLLOW_UPS
  follow-up questions about it before moving on;
- the candidate can ask the interviewer things at any time (repeat that,
  what do you mean by X, can I get a hint) and gets an answer;
- after the last question the interviewer asks "Do you have any questions
  for me?" and answers them, like the end of a real interview.

Every message is stored in interview_messages, and the whole conversation is
given to the AI on each turn. When the interviewer moves on, the candidate's
first answer and their follow-up answers are saved together as the main
question's answer, so the existing batch evaluation scores all of it.
Follow-ups never become interview_details rows: the planned question count
and the scorecard stay exactly as in a standard interview.
"""
from __future__ import annotations

import logging
import os
import re

import db
from ai.chat_client import chat, json_object

logger = logging.getLogger(__name__)

STYLE_STANDARD = "standard"
STYLE_CONVERSATIONAL = "conversational"

MAX_FOLLOW_UPS = max(0, int(os.environ.get("MOCK_INTERVIEW_MAX_FOLLOW_UPS", "2")))
# After this many clarifications on one question the interviewer asks for
# the candidate's best answer instead of giving more hints.
MAX_CLARIFICATIONS = 3
# Once the candidate has answered, this many non-answer messages in a row
# (asking if it was right, asking for the answer) move the interview on, so
# the interviewer can never circle on one question.
MAX_STAYS_AFTER_ANSWER = 2
# Questions the candidate may ask at the end before the interview wraps up.
MAX_CLOSING_TURNS = 5

# The candidate asks to end now and get their score: the interview ends there,
# scored on what was covered. (The AI also recognises other wordings.)
_WRAP_UP = re.compile(
    r"\b(wrap(\s+it|\s+this|\s+the\s+interview)?\s+up|end\s+(the|this|my)\s+interview|"
    r"finish\s+(the|this|my)\s+interview|stop\s+(the|this)\s+interview|"
    r"(give|show|tell)\s+me\s+(my|the|a)\s+(score|report|result|marks?)|"
    r"(let'?s|can\s+we|please)\s+(end|finish|stop)(\s+here|\s+now)?\b)",
    re.IGNORECASE,
)
WRAP_UP_GOODBYE = "Sure, let's wrap up here. Thank you for the conversation. I'll put your report together now."
WRAP_UP_NOTHING = ("We haven't covered a question yet, so there is nothing to score. "
                   "Give this one a try, and you can wrap up any time after that.")


def wants_wrap_up(message):
    """True when the candidate asks to end the interview now."""
    return bool(_WRAP_UP.search(message or ""))
TURN_TIMEOUT_SECONDS = float(os.environ.get("MOCK_INTERVIEW_TURN_TIMEOUT_SECONDS", "15"))
HISTORY_MESSAGES = 40
MAX_ANSWER_CHARACTERS = 20000

CLOSING_INVITE = "That's all the questions I had for you. Before we wrap up, do you have any questions for me?"
CLOSING_GOODBYE = "Thank you for your time today. I'm preparing your report now."


def add_message(interview_id, role, kind, content, question_order=None):
    db.query(
        """INSERT INTO interview_messages (interview_id, question_order, role, kind, content)
           VALUES (%s, %s, %s, %s, %s)""",
        (interview_id, question_order, role, kind, (content or "").strip()[:MAX_ANSWER_CHARACTERS]),
    )


def interview_messages(interview_id):
    rows, _ = db.query(
        """SELECT id, question_order, role, kind, content, created_at
           FROM interview_messages WHERE interview_id = %s ORDER BY id""",
        (interview_id,), fetch=True,
    )
    return rows or []


def conversation_for_scoring(interview_id, max_characters=24000):
    """The interview's messages as speaker/text turns, newest kept if too long."""
    turns = [
        {"speaker": "Interviewer" if row["role"] == "interviewer" else "Candidate", "text": row.get("content") or ""}
        for row in interview_messages(interview_id)
        if (row.get("content") or "").strip()
    ]
    while turns and sum(len(turn["text"]) for turn in turns) > max_characters:
        turns.pop(0)
    return turns


def public_messages(rows):
    return [
        {
            "role": row["role"],
            "kind": row["kind"],
            "content": row.get("content") or "",
            "question_order": row.get("question_order"),
        }
        for row in rows
    ]


def combined_answer(rows, question_order, latest_answer=None):
    """The candidate's first answer to a main question plus each follow-up
    question and its answer, as one text for scoring. Clarifying questions
    the candidate asked are left out: they are not part of the answer."""
    parts = []
    pending_follow_up = None
    for row in rows:
        if row.get("question_order") != question_order:
            continue
        if row["role"] == "interviewer" and row["kind"] == "follow_up":
            pending_follow_up = row.get("content") or ""
        elif row["role"] == "candidate" and row["kind"] == "answer":
            content = (row.get("content") or "").strip()
            if not parts:
                parts.append(content)
            else:
                parts.append(f"Follow-up question: {pending_follow_up or ''}\nAnswer: {content}")
            pending_follow_up = None
    if latest_answer:
        if not parts:
            parts.append(latest_answer.strip())
        else:
            parts.append(f"Follow-up question: {pending_follow_up or ''}\nAnswer: {latest_answer.strip()}")
    return "\n\n".join(part for part in parts if part)[:MAX_ANSWER_CHARACTERS]


def _scope(interview):
    if interview.get("round_type") == "hr":
        return "an HR / behavioural"
    return f"a technical ({interview.get('role_name') or interview.get('subject') or 'general'})"


def _transcript(rows):
    lines = []
    for row in rows[-HISTORY_MESSAGES:]:
        who = "Interviewer" if row["role"] == "interviewer" else "Candidate"
        lines.append(f"{who}: {row.get('content') or ''}")
    return "\n".join(lines) or "(nothing yet)"


def _memory_block(memories):
    if not memories:
        return "Nothing is known about this candidate from earlier interviews."
    return "What you remember about this candidate from earlier interviews:\n" + "\n".join(
        f"- {item}" for item in memories[:8]
    )


PERSONA = (
    "You are Alex, a warm, professional and attentive interviewer running {scope} mock interview "
    "at {difficulty} level for {name}. You speak, not write: replies are read aloud, so use short "
    "natural sentences, no markdown, no lists, no emojis, at most 60 words. English only."
)


def _call(system, user, *, temperature=0.6):
    raw = chat(
        [{"role": "system", "content": system}, {"role": "user", "content": user}],
        json_mode=True,
        temperature=temperature,
        timeout=TURN_TIMEOUT_SECONDS,
        max_retries=1,
        request_kind="interviewer_turn",
    )
    return json_object(raw)


def intro(interview, candidate_name, memories):
    """A short spoken welcome. Never fails: falls back to a fixed greeting."""
    name = (candidate_name or "there").split()[0]
    fallback = (
        f"Hi {name}, I'm Alex, and I'll be your interviewer today. This is a conversation, so feel free "
        "to ask me to repeat a question, explain what I mean, or give you a hint at any time. Let's begin."
    )
    system = PERSONA.format(scope=_scope(interview), difficulty=interview.get("difficulty"), name=name) + (
        "\nWrite the opening of the interview: greet the candidate by first name, introduce yourself, say "
        "this will be a conversation and they can ask you to repeat, clarify or give a hint at any time. "
        "If you remember something useful from earlier interviews (a weak topic, progress), mention it "
        "in one friendly sentence. Do NOT ask the first question; it is added after your greeting. "
        'Reply as JSON: {"reply": "..."}'
    )
    try:
        result = _call(system, _memory_block(memories), temperature=0.7)
        reply = str(result.get("reply") or "").strip()
        return reply or fallback
    except Exception:
        logger.warning("Conversational interview intro failed; using the fixed greeting.", exc_info=True)
        return fallback


def interviewer_turn(interview, candidate_name, main_question, rows, question_order, message, memories):
    """Decide how the interviewer responds to one candidate message.

    Returns {"intent": "answer"|"question"|"wrap_up"|"other", "decision": "stay"|"follow_up"|"next",
    "reply": str}. On any AI failure the message is treated as an answer and
    the interview moves on, so a slow AI can never trap the candidate.
    """
    this_question = [row for row in rows if row.get("question_order") == question_order]
    follow_ups_used = sum(1 for row in this_question if row["role"] == "interviewer" and row["kind"] == "follow_up")
    clarifications = sum(1 for row in this_question if row["role"] == "candidate" and row["kind"] == "candidate_question")
    has_answer = any(row["role"] == "candidate" and row["kind"] == "answer" for row in this_question)
    stays_since_answer = 0
    for row in reversed(this_question):
        if row["role"] == "candidate" and row["kind"] == "answer":
            break
        if row["role"] == "candidate":
            stays_since_answer += 1
    follow_ups_left = max(0, MAX_FOLLOW_UPS - follow_ups_used)
    name = (candidate_name or "the candidate").split()[0]

    system = PERSONA.format(scope=_scope(interview), difficulty=interview.get("difficulty"), name=name) + f"""

The current main question is: "{main_question}"
{"The candidate has already given a first answer to it." if has_answer else "The candidate has not answered it yet."}
Follow-up questions you may still ask about it: {follow_ups_left}.
Clarifying questions the candidate has already asked about it: {clarifications} (limit {MAX_CLARIFICATIONS}).

Classify the candidate's latest message and respond:
- intent "question": they ask you something (repeat the question, what a term means, what you are
  looking for, a hint, how long to answer). Answer it helpfully and briefly. A hint points in a
  direction but NEVER gives the answer away. To repeat, restate the question. If the clarification
  limit is reached, kindly ask for their best answer instead. decision "stay".
  EXCEPTION: if they have already answered and now ask whether they were right, ask you to explain
  or give the correct answer, or say they have nothing more to add, tell them warmly that detailed
  feedback and model answers come in their report at the end, and move on: decision "next".
- intent "answer": an attempt to answer the current question or your follow-up, including "I don't
  know". React in one natural sentence the way a real interviewer would (acknowledge a point they
  made). NEVER say whether the answer is right or wrong, never give the correct answer, never score:
  feedback comes in the final report. Then:
  * decision "follow_up" if follow-ups are left AND the answer is vague, incomplete, too short, or
    mentions something worth probing. Ask exactly ONE short follow-up question that builds on what
    they said, from a NEW angle: never repeat or rephrase a follow-up you already asked. Do not ask
    a follow-up after "I don't know"; move on kindly instead.
  * otherwise decision "next" with a brief transition. Do NOT ask the next main question; it is
    added after your reply.
- intent "wrap_up": they ask to end, finish or wrap up the interview now, or to get their score or
  report now. decision "next". (The server ends the interview and makes the report.)
- intent "other": small talk, nerves, or off-topic. Respond kindly in one sentence and steer back to
  the current question. decision "stay".
Use what you remember about the candidate only when it is relevant, naturally, and briefly.

Reply as JSON: {{"intent": "question"|"answer"|"wrap_up"|"other", "decision": "stay"|"follow_up"|"next", "reply": "..."}}"""
    user = (
        f"{_memory_block(memories)}\n\nConversation so far:\n{_transcript(rows)}\n\n"
        f"Candidate's latest message: {message}"
    )
    try:
        result = _call(system, user)
    except Exception:
        logger.warning("Interviewer turn failed; treating the message as an answer.", exc_info=True)
        return {"intent": "answer", "decision": "next", "reply": "Thank you.", "fallback": True}

    intent = str(result.get("intent") or "").strip().lower()
    decision = str(result.get("decision") or "").strip().lower()
    reply = str(result.get("reply") or "").strip()
    if intent == "wrap_up":
        return {"intent": "wrap_up", "decision": "next", "reply": WRAP_UP_GOODBYE}
    if intent not in {"question", "answer", "other"}:
        intent = "answer"
    if intent == "answer":
        if decision not in {"follow_up", "next"}:
            decision = "follow_up"
        if decision == "follow_up" and follow_ups_left <= 0:
            decision = "next"
    elif has_answer and (decision == "next" or stays_since_answer + 1 >= MAX_STAYS_AFTER_ANSWER):
        # Already answered: asking if it was right never keeps the interview here.
        decision = "next"
    else:
        decision = "stay"
    if not reply or (decision == "next" and intent != "answer" and result.get("decision") != "next"):
        reply = {"stay": "Take your time. Let me know your answer whenever you're ready.",
                 "next": "Good question. You'll get detailed feedback and model answers in your report at the end. Let's move on.",
                 "follow_up": "Could you tell me a bit more about that?"}[decision]
    return {"intent": intent, "decision": decision, "reply": reply}


def closing_turn(interview, candidate_name, rows, message, closing_turns_used):
    """The candidate's questions at the end. Returns {"reply", "done"}."""
    if closing_turns_used >= MAX_CLOSING_TURNS:
        return {"reply": CLOSING_GOODBYE, "done": True}
    name = (candidate_name or "the candidate").split()[0]
    system = PERSONA.format(scope=_scope(interview), difficulty=interview.get("difficulty"), name=name) + """

All the interview questions are done and you asked whether the candidate has any questions for you.
- If they have no questions, or say goodbye or thanks, thank them warmly in one sentence and set
  done to true.
- If they ask something (about the role, what you look for in candidates, how they did, how to
  prepare, career advice), answer it honestly and helpfully. You are a practice interviewer, so do
  not invent a real company, salary or hiring decision; give general, useful guidance. Do not give
  scores: the report covers that. End by asking if they have anything else. done false.
Reply as JSON: {"reply": "...", "done": true|false}"""
    user = f"Conversation so far:\n{_transcript(rows)}\n\nCandidate's latest message: {message}"
    try:
        result = _call(system, user)
    except Exception:
        logger.warning("Closing turn failed; ending the interview.", exc_info=True)
        return {"reply": CLOSING_GOODBYE, "done": True}
    reply = str(result.get("reply") or "").strip() or CLOSING_GOODBYE
    done = result.get("done")
    if isinstance(done, str):
        done = done.strip().lower() == "true"
    return {"reply": reply, "done": bool(done)}


def memory_query(interview, main_question, message=""):
    scope = interview.get("role_name") or interview.get("subject") or "HR interview"
    return f"{scope}: {main_question or ''} {message or ''}".strip()

