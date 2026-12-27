"""Low-level OpenAI chat and audio transcription transport."""

import json
import logging
import os
import re

from openai import OpenAI
from services.ai_usage import current_usage_context, measure_request, record_provider_usage


OPENAI_REQUEST_TIMEOUT_SECONDS = float(
    os.environ.get("OPENAI_REQUEST_TIMEOUT_SECONDS", "20")
)
OPENAI_MAX_RETRIES = max(0, int(os.environ.get("OPENAI_MAX_RETRIES", "2")))
OPENAI_QUESTION_TIMEOUT_SECONDS = float(
    os.environ.get("OPENAI_QUESTION_TIMEOUT_SECONDS", "10")
)
client = None
logger = logging.getLogger(__name__)

MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip()
EVAL_MODEL = os.environ.get("OPENAI_EVAL_MODEL", "gpt-5-mini").strip()
# GPT-5 models think before answering; at their default ("medium") grading five
# answers took longer than the 20-second request limit, every try timed out and
# learners only ever got the provisional report. "low" answers in seconds and
# is plenty for a correct/partial/wrong verdict.
EVAL_REASONING_EFFORT = os.environ.get("OPENAI_EVAL_REASONING_EFFORT", "low").strip().lower()
# One answer-grading call may take this long (all answers in one reply).
OPENAI_BATCH_EVALUATION_TIMEOUT_SECONDS = float(
    os.environ.get("OPENAI_BATCH_EVALUATION_TIMEOUT_SECONDS", "45")
)
TRANSCRIPTION_MODEL = os.environ.get(
    "OPENAI_TRANSCRIPTION_MODEL", "gpt-4o-mini-transcribe"
).strip()
TRANSCRIPTION_PROMPTS = {
    "hr": "This is a spoken HR or behavioral interview answer.",
}
TECHNICAL_TRANSCRIPTION_TERMS = {
    "python": "Python, tuple, list, dictionary, decorator, generator, docstring, exception, endpoint, URL, URI, REST API, JSON",
    "javascript": "JavaScript, JSX, HTML, CSS, closure, promise, async, await, prototype, event loop, DOM",
    "react": "React, JavaScript, JSX, HTML, component, props, state, hook, useEffect, lifecycle, context, virtual DOM",
    "sql": "SQL, WHERE clause, SELECT, UPDATE statement, DELETE statement, TRUNCATE statement, INSERT, FROM, JOIN, GROUP BY, ORDER BY, HAVING, primary key, foreign key, database, table, record, rollback, commit, backslash, backspace",
    "mysql": "MySQL, SQL, WHERE clause, SELECT, UPDATE statement, DELETE statement, TRUNCATE statement, query, index, join, transaction, normalization, InnoDB, primary key, foreign key, database, table, record, rollback",
    "flask": "Flask, route, blueprint, request, response, decorator, WSGI, SQLAlchemy",
    "data science": "data science, DataFrame, NumPy, pandas, feature, distribution, correlation",
    "machine learning": "machine learning, model, training, inference, feature, overfitting, validation",
}

GENERAL_TECHNICAL_TRANSCRIPTION_TERMS = (
    "API, REST API, endpoint, URL, URI, HTTP, HTTPS, JSON, JavaScript, JSX, "
    "HTML, CSS, frontend, backend, database, SQL, WHERE clause, primary key, foreign key, table, record"
)


def validate_configured_models():
    """Fail fast when required OpenAI configuration is absent."""
    if not os.environ.get("OPENAI_API_KEY", "").strip():
        raise RuntimeError("OPENAI_API_KEY must be configured at startup.")
    configured_models = {
        "OPENAI_MODEL": MODEL,
        "OPENAI_EVAL_MODEL": EVAL_MODEL,
        "OPENAI_TRANSCRIPTION_MODEL": TRANSCRIPTION_MODEL,
    }
    invalid = {
        setting: model
        for setting, model in configured_models.items()
        if not model
    }
    if invalid:
        details = ", ".join(
            f"{setting}={model!r}" for setting, model in invalid.items()
        )
        raise RuntimeError(
            "OpenAI model configuration is missing or invalid at startup: "
            f"{details}."
        )


def _get_client():
    """Create the SDK client only after configuration has been validated."""
    global client
    if client is None:
        validate_configured_models()
        client = OpenAI(
            api_key=os.environ["OPENAI_API_KEY"],
            timeout=OPENAI_REQUEST_TIMEOUT_SECONDS,
            # The SDK retries transient network, timeout, 429 and 5xx errors
            # with backoff. Keep the retry policy explicit and configurable.
            max_retries=OPENAI_MAX_RETRIES,
        )
    return client


def _clean_prompt_context(value, max_characters):
    if value is None:
        return ""
    return " ".join(str(value).split())[:max_characters].strip()


def build_transcription_prompt(round_type, subject=None, question=None, candidate_name=None):
    """Build concise Whisper context without making another model request."""
    subject_text = _clean_prompt_context(subject, 150)
    question_text = _clean_prompt_context(question, 500)
    candidate_text = _clean_prompt_context(candidate_name, 100)
    if not subject_text and not question_text and not candidate_text:
        return None

    if subject_text.casefold() == "candidate self-introduction":
        parts = ["Transcribe a candidate's spoken self-introduction for a mock interview."]
        parts.append(
            "Transcribe in the language or languages actually spoken: English, "
            "Tamil, or Tamil-English mixed speech. Write Tamil words in Tamil "
            "script and keep spoken English words in Latin script. Preserve "
            "code-switching; do not translate, transliterate, summarize, or "
            "rewrite the candidate's words."
        )
        parts.append(
            "Listen carefully for proper nouns, including the candidate's name, "
            "village, town, city, district, state, school, college, employer, "
            "project, and internship names. These may be Indian names that are "
            "less common in general English."
        )
        parts.append(
            "Preserve every spoken word and the proper nouns the audio supports. "
            "Do not replace an unfamiliar name or place with a familiar "
            "sound-alike word, omit it, or guess a place that was not spoken. "
            "Use the closest faithful spelling when the exact spelling cannot "
            "be determined from audio alone."
        )
        parts.append(
            "Optional recognition vocabulary, not facts about this candidate: "
            "Nehru Memorial College; Puthanampatti; Kongunadu College. Consider these spellings "
            "only when the spoken syllables and surrounding context support "
            "them. Nehru and Nair are different names; do not substitute one "
            "for the other based on familiarity. Do not force either example "
            "into the transcript. Kongunadu and Kundaladu are different "
            "spellings; choose only what the audio supports."
        )
        if candidate_text:
            parts.append(
                f"The candidate's name is {candidate_text}; use that spelling "
                "only if the name is spoken."
            )
        return " ".join(parts)

    if round_type == "hr":
        parts = [TRANSCRIPTION_PROMPTS["hr"]]
        if question_text:
            parts.append(f"The candidate is answering: {question_text}")
        if candidate_text:
            parts.append(
                f"The candidate's name is {candidate_text}; use that spelling "
                "only if the name is spoken."
            )
        parts.append("Transcribe every spoken word, including the first word; preserve the candidate's wording and intended meaning.")
        parts.append("Listen carefully for Indian personal names and proper nouns; do not replace a name with a phonetically similar common word.")
        return " ".join(parts)

    topic = subject_text or "a technical topic"
    parts = [f"Technical interview about {topic}."]
    if question_text:
        parts.append(f"The candidate is answering: {question_text}")
    if candidate_text:
        parts.append(
            f"The candidate's name is {candidate_text}; use that spelling "
            "only if the name is spoken."
        )
    parts.append("Transcribe every spoken word, including the first word. Use the correct spelling of technical terminology where applicable.")
    parts.append("Listen carefully for Indian personal names and proper nouns; do not replace a name with a phonetically similar common word.")
    parts.append(f"Common technical terminology includes: {GENERAL_TECHNICAL_TRANSCRIPTION_TERMS}.")
    terms = TECHNICAL_TRANSCRIPTION_TERMS.get(subject_text.casefold())
    if terms:
        parts.append(f"Relevant terminology includes: {terms}.")
    return " ".join(parts)


def transcribe_audio(
    audio_file,
    filename="answer.webm",
    round_type="technical",
    subject=None,
    question=None,
    content_type=None,
    candidate_name=None,
):
    """Transcribe a recorded candidate answer using OpenAI."""
    resolved_content_type = (
        (content_type or "audio/webm").split(";", 1)[0].strip().lower()
        or "audio/webm"
    )
    request_options = {
        "file": (filename or "answer.webm", audio_file, resolved_content_type),
        "model": TRANSCRIPTION_MODEL,
        # No forced language: another language comes back in its own script
        # and the SkillDARA app asks the candidate to speak English.
        # gpt-4o-mini-transcribe returns the OpenAI transcription JSON object.
        "response_format": "json",
        "temperature": 0,
    }
    prompt = build_transcription_prompt(round_type, subject, question, candidate_name)
    if prompt:
        request_options["prompt"] = prompt
    transcription, response_time_ms = measure_request(
        lambda: _get_client().audio.transcriptions.create(**request_options)
    )
    _record_usage_safely(
        transcription, model_name=TRANSCRIPTION_MODEL,
        response_time_ms=response_time_ms, request_kind="audio_transcription",
    )
    text = transcription if isinstance(transcription, str) else transcription.text
    cleaned = (text or "").strip()
    if _is_transcription_prompt_echo(cleaned, prompt, candidate_name=candidate_name):
        return ""
    return cleaned


def _is_transcription_prompt_echo(transcript, prompt, candidate_name=None):
    """Reject empty-audio hallucinations where Whisper echoes its own prompt."""
    normalized = " ".join(str(transcript or "").split()).casefold()
    if not normalized:
        return False
    markers = (
        "transcribe every spoken word",
        "use the correct spelling of technical terminology",
        "listen carefully for indian personal names",
        "common technical terminology includes:",
        "use that spelling only if the name is spoken",
        "transcribe a candidate's spoken self-introduction",
        "preserve code-switching; do not translate",
        "optional recognition vocabulary, not facts about this candidate",
        "வணக்கம், நான் சுரேஷ்",
        "நெக்ரு மெமோரியல்",
        "புதனம்பட்டி",
    )
    if any(marker in normalized for marker in markers):
        return True
    stripped_name = " ".join(str(candidate_name or "").split()).strip(" .,!?;:\"'").casefold()
    if stripped_name:
        bare = re.sub(r"[^\w\s]", "", normalized).strip()
        if bare in {
            stripped_name,
            f"hello {stripped_name}",
            f"hi {stripped_name}",
            f"hey {stripped_name}",
        }:
            return True
    normalized_prompt = " ".join(str(prompt or "").split()).casefold()
    return bool(normalized_prompt and len(normalized) >= 24 and normalized in normalized_prompt)


def chat(
    messages,
    json_mode=False,
    temperature=0.7,
    *,
    model_override=None,
    timeout=None,
    max_retries=None,
    request_kind="chat",
    provider="openai",
    reasoning_effort=None,
    max_output_tokens=None,
):
    model_name = (model_override or MODEL).strip()
    request_options = {
        "model": model_name,
        "messages": messages,
        "response_format": {"type": "json_object"} if json_mode else None,
    }
    # GPT-5-family chat models reject non-default temperatures.  The callers
    # still provide their difficulty-specific values for compatible models;
    # omitting the unsupported field lets GPT-5 Mini use its required default.
    if not model_name.casefold().startswith("gpt-5"):
        request_options["temperature"] = temperature
        if max_output_tokens is not None:
            request_options["max_tokens"] = max_output_tokens
    elif reasoning_effort:
        request_options["reasoning_effort"] = reasoning_effort
    if model_name.casefold().startswith("gpt-5") and max_output_tokens is not None:
        request_options["max_completion_tokens"] = max_output_tokens

    request_client = _get_client()
    if timeout is not None or max_retries is not None:
        request_client = request_client.with_options(
            timeout=timeout if timeout is not None else OPENAI_REQUEST_TIMEOUT_SECONDS,
            max_retries=max_retries if max_retries is not None else OPENAI_MAX_RETRIES,
        )
    response, response_time_ms = measure_request(
        lambda: request_client.chat.completions.create(**request_options)
    )
    _record_usage_safely(
        response, model_name=model_name, response_time_ms=response_time_ms,
        request_kind=request_kind,
    )
    if request_kind == "question_generation" and response_time_ms > 5000:
        usage = getattr(response, "usage", None)
        logger.warning(
            "Slow OpenAI question-generation completion: model=%s elapsed_ms=%s prompt_tokens=%s completion_tokens=%s",
            model_name,
            response_time_ms,
            getattr(usage, "prompt_tokens", None),
            getattr(usage, "completion_tokens", None),
            extra={
                "event": "slow_question_generation_completion",
                "model_name": model_name,
                "prompt_tokens": getattr(usage, "prompt_tokens", None),
                "completion_tokens": getattr(usage, "completion_tokens", None),
                "duration_ms": response_time_ms,
            },
        )
    return response.choices[0].message.content


def answer_closing_question(question, focus=None):
    """Answer one learner-initiated question at the end of a practice interview."""
    question = " ".join(str(question or "").split())[:1000]
    focus = " ".join(str(focus or "").split())[:150]
    if not question:
        raise ValueError("Enter a question first.")
    context = f"Interview focus: {focus}." if focus else ""
    raw = chat(
        [
            {"role": "system", "content": (
                "You are a helpful mock interview coach. Answer the learner's own closing question directly, "
                "accurately, and in plain language. Keep the answer under 80 words. Do not ask a follow-up "
                "question, grade their interview, or invent personal facts. If the learner's message looks "
                "garbled, fragmented, or unclear due to speech-recognition errors, do not guess technical "
                "acronyms or concepts (such as expanding 'CD' to Continuous Deployment); instead, politely "
                "ask them to repeat their question."
            )},
            {"role": "user", "content": f"{context}\nLearner question: {question}".strip()},
        ],
        temperature=0.2,
        request_kind="closing_question",
        max_output_tokens=140,
    )
    answer = " ".join(str(raw or "").split())[:700]
    if not answer:
        raise RuntimeError("The coach could not prepare an answer.")
    return answer


def answer_interview_clarification(current_question, candidate_message, intent="doubt", focus=None, history=None):
    """Briefly clarify a term/doubt or give a gentle hint for the current question."""
    current_question = " ".join(str(current_question or "").split())[:1000]
    candidate_message = " ".join(str(candidate_message or "").split())[:1000]
    focus = " ".join(str(focus or "").split())[:150]
    if not current_question or not candidate_message:
        raise ValueError("Current question and candidate message are required.")
    is_hint = str(intent).strip().lower() == "hint"
    guidance = (
        "Give a brief, helpful hint (1-2 sentences, under 45 words) that nudges the candidate "
        "toward the right concept without giving away the complete answer."
        if is_hint
        else "Answer the candidate's specific doubt, learning question, or concept request directly in plain, "
             "encouraging language (2-3 sentences, under 70 words). "
             "Never respond as if they are asking about your own personal skills. If they ask "
             "what the question means or what is expected, briefly explain what the interviewer "
             "is asking (for example, naming a couple of relevant concept areas) without giving "
             "away a full graded answer. If they ask about a specific concept, topic, general learning "
             "guidance (such as how to learn Python easily or SQL concepts), or an earlier interview "
             "question, directly explain that requested topic or question clearly without deflecting "
             "or answering the Current interview question itself. Do NOT refuse general technical or "
             "learning guidance, and do NOT force unrelated doubts into the Current interview question."
    )
    context = f"Interview focus: {focus}." if focus else ""
    history_lines = []
    if isinstance(history, list):
        for item in history[-6:]:
            if not isinstance(item, dict):
                continue
            role_label = "Candidate" if str(item.get("role") or "").lower() == "candidate" else "Interviewer"
            item_text = " ".join(str(item.get("text") or "").split())[:400]
            if item_text:
                history_lines.append(f"{role_label}: {item_text}")
    history_block = ("\nPrevious clarification exchange:\n" + "\n".join(history_lines)) if history_lines else ""
    raw = chat(
        [
            {"role": "system", "content": (
                "You are a friendly, professional mock interviewer. "
                f"{guidance} Do not evaluate or score the candidate."
            )},
            {"role": "user", "content": (
                f"{context}\nCurrent interview question: {current_question}{history_block}\n"
                f"Candidate message: {candidate_message}"
            ).strip()},
        ],
        temperature=0.2,
        request_kind="interview_clarification",
        max_output_tokens=160,
    )
    reply = " ".join(str(raw or "").split())[:500]
    if not reply:
        raise RuntimeError("Could not prepare a clarification right now.")
    return reply


def _record_usage_safely(response, *, model_name, response_time_ms, request_kind):
    """Usage telemetry must never turn a successful provider response into failure."""
    try:
        record_provider_usage(
            response,
            provider="openai",
            model_name=model_name,
            response_time_ms=response_time_ms,
        )
    except Exception:
        logger.exception(
            "Could not persist AI usage after successful provider response",
            extra={"event": "ai_usage_persistence_failed", "request_kind": request_kind,
                   "model_name": model_name, **current_usage_context()},
        )


def json_object(raw):
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError("The AI response was not a JSON object.")
    return value


def score(value, field):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"The AI returned an invalid {field} score.") from None
    if not 0 <= number <= 10:
        raise ValueError(f"The AI returned an out-of-range {field} score.")
    return number
