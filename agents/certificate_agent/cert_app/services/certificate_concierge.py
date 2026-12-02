"""LLM interpretation for natural-language certificate management requests."""
from __future__ import annotations

import json
import re
from typing import Dict, List

from langchain_openai import ChatOpenAI

from cert_app.config import get_settings
from cert_app.services.usage_service import record_llm_usage


def _json_object(raw: str) -> Dict:
    cleaned = re.sub(r"```(?:json)?|```", "", raw or "").strip()
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if not match:
        return {}
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


# Steps of a certificate task where the learner is asked for one value.
_TASK_STEPS = {
    "email_step": "the email address to send the certificate to",
    "name_step": "the name to print on the certificate",
    "code_step": "the six-digit code that was emailed to them",
}
_REQUEST_INTENTS = {
    "rename_certificate", "email_certificate", "download_certificate", "list_certificates",
    "start_new_exam", "question", "unknown",
}
_CONFIRMATION_INTENTS = {"confirm", "revise", "cancel", "question"}
_TASK_INTENTS = {
    "provide_value", "question", "cancel", "change_certificate",
    "rename_certificate", "email_certificate", "unknown",
}


def _allowed_intents(phase: str) -> set:
    if phase.endswith("confirmation"):
        return _CONFIRMATION_INTENTS
    if phase in _TASK_STEPS:
        return _TASK_INTENTS
    return _REQUEST_INTENTS


def interpret_certificate_request(
    message: str,
    context: str | None = None,
    certificates: List[Dict] | None = None,
    selected_certificate_id: int | None = None,
) -> Dict:
    """Understand a learner's message about their certificates and, when it
    is a question, answer it from their own certificate records.

    This only interprets and answers: it performs no action. Renaming and
    emailing still need the learner's confirmation (and the emailed code)."""
    settings = get_settings()
    phase = context or "request"
    certificates = certificates or []
    selected = next((c for c in certificates if c.get("id") == selected_certificate_id), None)

    if phase.endswith("confirmation"):
        intents = """- confirm (they agree to go ahead)
- revise (they want a different value)
- cancel
- question (they ask something instead; answer it in `reply`, then ask whether to go ahead)"""
    elif phase in _TASK_STEPS:
        intents = f"""The learner was just asked for {_TASK_STEPS[phase]}.
- provide_value (the message gives that value, even inside a sentence)
- question (they ask something, e.g. what name, course, score or date is on the certificate;
  answer it in `reply` from the records, then ask again for {_TASK_STEPS[phase]})
- cancel (they no longer want to do this)
- change_certificate (they want a different certificate than the selected one)
- rename_certificate (they want to change the printed name first)
- email_certificate (they want to email the certificate instead)
- unknown (anything else; in `reply` say briefly what you can help with, then ask again for {_TASK_STEPS[phase]})"""
    else:
        intents = """- rename_certificate (they want a different name printed on a certificate)
- email_certificate (they want the PDF sent by email)
- download_certificate
- list_certificates (they want to see all their certificates)
- start_new_exam (they want to take another / the next exam, retry, or name a new topic to be tested on)
- question (they ask about their certificates: names, courses, scores, dates, numbers, how many;
  answer it in `reply` from the records)
- unknown"""

    prompt = f"""You are CertifyAI's certificate assistant. Understand the learner's message naturally.

Conversation phase: {phase}
The learner's certificates (their own records; printed_name is the name exactly as printed):
{json.dumps(certificates, default=str)}
Selected certificate: {json.dumps(selected, default=str) if selected else "none"}
Learner message: {message!r}

Return only JSON: {{"intent":"...","reply":"..."}}. intent must be one of:
{intents}

Rules:
- Give a short, friendly `reply` for `question` and `unknown`; leave it empty otherwise.
- Answer only from the records above. If they do not hold the answer, say so. Never invent
  names, scores, dates, numbers or email addresses.
- When the learner says "it" or "this certificate", they mean the selected certificate.
- Do not claim that anything was sent, changed or done: this is understanding and answering only."""
    try:
        llm = ChatOpenAI(
            model=settings.OPENAI_MODEL,
            temperature=0,
            api_key=settings.OPENAI_API_KEY,
            max_tokens=300,
        )
        response = llm.invoke(prompt)
        record_llm_usage("certificate_concierge", response)
        result = _json_object(str(response.content))
        if result.get("intent") in _allowed_intents(phase):
            return result
    except Exception:
        pass
    return {
        "intent": "unknown",
        "reply": "I can help you download or email a certificate, or start your next exam. What would you like to do?",
    }
