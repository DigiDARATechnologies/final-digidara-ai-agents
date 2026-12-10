"""Long-term memory of each candidate across mock interviews, backed by mem0.

The conversational interviewer recalls what it learned in earlier interviews
(background, target role, strong and weak topics, recurring mistakes) so it
can greet a returning candidate and probe the areas they found hard before.
Every answered question and every finished report is added to the
candidate's memory.

Memory is optional and never on the critical path (same design as
agents/resume_builder_agent/backend/app/services/memory.py):
- It is on when OPENAI_API_KEY is set, unless MEM0_ENABLED is false.
  mem0 uses OpenAI for fact extraction and embeddings.
- Memories live in the Qdrant server (MEM0_QDRANT_HOST/PORT, the `qdrant`
  service in docker-compose.yml). This agent runs several gunicorn workers,
  and mem0's embedded on-disk store can only be opened by one process.
- Any failure (mem0 not installed, Qdrant or OpenAI unreachable) is logged
  and the interview carries on without memory.
- Adding memories happens on a background thread, so it never slows a reply.
"""
from __future__ import annotations

import logging
import os
import threading
from typing import Any

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_client: Any = None
_failed = False


def memory_enabled() -> bool:
    flag = os.getenv("MEM0_ENABLED", "true").strip().lower()
    return flag in {"1", "true", "yes"} and bool(os.getenv("OPENAI_API_KEY"))


def memory_user(student_id) -> str:
    """The mem0 user id of one student of this agent."""
    return f"mock_interview:{int(student_id)}"


def _config() -> dict[str, Any]:
    return {
        "vector_store": {
            "provider": "qdrant",
            "config": {
                "collection_name": os.getenv("MEM0_COLLECTION", "mock_interview_memory"),
                "host": os.getenv("MEM0_QDRANT_HOST", "qdrant"),
                "port": int(os.getenv("MEM0_QDRANT_PORT", "6333")),
                "embedding_model_dims": 1536,
            },
        },
        "llm": {
            "provider": "openai",
            "config": {
                "model": os.getenv("MEM0_LLM_MODEL") or os.getenv("OPENAI_MODEL") or "gpt-4o-mini",
                "temperature": 0,
            },
        },
        "embedder": {
            "provider": "openai",
            "config": {"model": os.getenv("MEM0_EMBEDDING_MODEL", "text-embedding-3-small")},
        },
        "history_db_path": os.path.join(os.getenv("MEM0_DIR", "/tmp/mem0"), "history.db"),
        "custom_instructions": (
            "Remember facts about a job candidate practising mock interviews: their background, "
            "education, experience, projects, target role and skills they mention; topics they "
            "answered well; topics, concepts and mistakes they struggled with; how they communicate "
            "(too brief, rambling, nervous, confident); scores and feedback from finished interview "
            "reports. A newer fact replaces an older one about the same thing. Do not store the "
            "interviewer's own questions as facts about the candidate."
        ),
    }


def _memory():
    global _client, _failed
    if not memory_enabled() or _failed:
        return None
    if _client is not None:
        return _client
    with _lock:
        if _client is None and not _failed:
            try:
                # Read by mem0 at import time: no usage data leaves the server.
                os.environ.setdefault("MEM0_TELEMETRY", "False")
                os.environ.setdefault("MEM0_DIR", "/tmp/mem0")
                os.makedirs(os.environ["MEM0_DIR"], exist_ok=True)
                from mem0 import Memory

                _client = Memory.from_config(_config())
            except Exception:
                _failed = True
                logger.warning("mem0 memory is unavailable; interviews continue without it.", exc_info=True)
    return _client


def recall(student_id, query: str, limit: int = 6) -> list[str]:
    """The candidate's memories most relevant to `query` (empty when memory
    is off, unavailable, or nothing is known yet)."""
    memory = _memory() if student_id else None
    if memory is None or not (query or "").strip():
        return []
    try:
        found = memory.search(query[:2000], top_k=limit, filters={"user_id": memory_user(student_id)})
    except Exception:
        logger.warning("mem0 search failed", exc_info=True)
        return []
    results = found.get("results", []) if isinstance(found, dict) else found or []
    return [str(item.get("memory")) for item in results if isinstance(item, dict) and item.get("memory")]


def remember(student_id, messages: list[dict[str, str]], source: str = "mock_interview") -> None:
    """Adds conversation turns to the candidate's memory in the background."""
    memory = _memory() if student_id else None
    turns = [m for m in messages if (m.get("content") or "").strip()]
    if memory is None or not turns:
        return

    def add():
        try:
            memory.add(turns, user_id=memory_user(student_id), metadata={"source": source})
        except Exception:
            logger.warning("mem0 add failed", exc_info=True)

    threading.Thread(target=add, name="mem0-add", daemon=True).start()


def remember_report(student_id, interview_row: dict, result: dict) -> None:
    """Adds a finished interview's outcome (scores, strengths, weaknesses)."""
    scope = interview_row.get("role_name") or interview_row.get("subject") or "HR"
    lines = [
        f"I finished a {interview_row.get('round_type', 'technical')} mock interview on {scope} "
        f"at {interview_row.get('difficulty', 'intermediate')} level.",
    ]
    if result.get("overall_score") is not None:
        lines.append(f"My overall score was {result['overall_score']}/10.")
    for label, key in (("My strengths", "strengths"), ("Areas I need to improve", "weaknesses")):
        value = str(result.get(key) or "").strip()
        if value:
            lines.append(f"{label}: {value[:800]}")
    weak = ((result.get("subject_breakdown") or {}).get("weak_subjects")) or []
    if weak:
        lines.append("Subjects I was weak in: " + ", ".join(map(str, weak[:6])) + ".")
    remember(student_id, [{"role": "user", "content": " ".join(lines)}], source="mock_interview_report")


def forget(student_id) -> None:
    """Deletes every memory of one candidate (DPDP erasure)."""
    memory = _memory() if student_id else None
    if memory is None:
        return
    try:
        memory.delete_all(user_id=memory_user(student_id))
    except Exception:
        logger.warning("mem0 delete_all failed", exc_info=True)
