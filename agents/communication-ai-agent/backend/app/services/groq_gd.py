"""Group Discussion (GD) LLM service for topics and Agent 1 / Agent 2 debate turns.

Keeps Agent 1 (proponent) and Agent 2 (challenger) as separate personas,
passes the full prior discussion context to every AI turn, respects difficulty
levels, and never evaluates AI turns.
"""

from __future__ import annotations

import logging

from .groq_common import ALLOWED_DIFFICULTIES, _chat, _extract_json
from .level_rules import generation_rule

logger = logging.getLogger(__name__)

SPEAKER_LABELS = {
    "agent_1": "Agent 1 (Proponent)",
    "agent_2": "Agent 2 (Challenger)",
    "human": "Human Participant",
}

PREDEFINED_GD_TOPICS = {
    "easy": [
        {
            "title": "Online Classes vs Classroom Learning",
            "description": "Discuss whether online classes or traditional classrooms help students learn better.",
            "difficulty": "easy",
            "source": "predefined",
        },
        {
            "title": "Should Smartphones Be Allowed in Colleges",
            "description": "Debate the benefits and distractions of smartphones on campus.",
            "difficulty": "easy",
            "source": "predefined",
        },
        {
            "title": "Teamwork vs Individual Work",
            "description": "Discuss when working in a team is better than working alone.",
            "difficulty": "easy",
            "source": "predefined",
        },
    ],
    "medium": [
        {
            "title": "Remote Work vs Office Work for Fresh Graduates",
            "description": "Debate whether early-career professionals grow faster remotely or in an office.",
            "difficulty": "medium",
            "source": "predefined",
        },
        {
            "title": "AI Tools in Education: Help or Hindrance",
            "description": "Discuss whether AI assistants improve learning or reduce critical thinking.",
            "difficulty": "medium",
            "source": "predefined",
        },
        {
            "title": "Skills vs Degrees in Tech Hiring",
            "description": "Debate whether practical skills should matter more than formal degrees.",
            "difficulty": "medium",
            "source": "predefined",
        },
    ],
    "hard": [
        {
            "title": "Strict AI Regulation vs Rapid Innovation",
            "description": "Debate whether governments should tightly regulate AI or prioritize fast innovation.",
            "difficulty": "hard",
            "source": "predefined",
        },
        {
            "title": "Data Privacy vs Personalised Digital Services",
            "description": "Analyze the trade-offs between strict user privacy and personalized platforms.",
            "difficulty": "hard",
            "source": "predefined",
        },
        {
            "title": "Automation and the Future of Entry-Level Jobs",
            "description": "Debate how automation reshapes entry-level careers and workforce upskilling.",
            "difficulty": "hard",
            "source": "predefined",
        },
    ],
}

_DIFFICULTY_GUIDANCE = {
    "easy": "Use simple, clear, everyday English sentences suitable for a beginner.",
    "medium": "Use clear, structured arguments with practical real-world examples.",
    "hard": "Use analytical, nuanced reasoning with concrete evidence and sharp counterpoints.",
}


def normalize_gd_difficulty(difficulty: str | None) -> str:
    value = str(difficulty or "medium").strip().lower()
    if value == "beginner":
        return "easy"
    return value if value in ALLOWED_DIFFICULTIES else "medium"


def get_predefined_gd_topics(difficulty: str = "medium") -> list[dict]:
    diff = normalize_gd_difficulty(difficulty)
    return [dict(item) for item in PREDEFINED_GD_TOPICS[diff]]


def generate_gd_topics(difficulty: str = "medium", count: int = 3, include_predefined: bool = True) -> list[dict]:
    """Return predefined and/or AI-generated GD topics for the requested difficulty."""
    diff = normalize_gd_difficulty(difficulty)
    topics = get_predefined_gd_topics(diff) if include_predefined else []
    needed = max(1, min(int(count or 3), 6))

    system_prompt = (
        "You generate engaging Group Discussion (GD) debate topics in English. "
        "Return valid JSON only: {\"topics\": [{\"title\": \"...\", \"description\": \"...\"}]}."
    )
    user_prompt = (
        f"Generate {needed} distinct Group Discussion topics for difficulty='{diff}'. "
        f"{_DIFFICULTY_GUIDANCE[diff]} "
        "Each topic must invite two opposing viewpoints and active human participation."
    )
    extra_rule = generation_rule(diff)
    if extra_rule:
        user_prompt = f"{user_prompt}\n{extra_rule}"

    try:
        raw = _chat(
            system_prompt,
            user_prompt,
            temperature=0.7,
            max_tokens=450,
            operation="gd.generate_topics",
            module="gd",
            service="groq_gd",
        )
        parsed = _extract_json(raw) or {}
        for item in parsed.get("topics") or []:
            title = str((item or {}).get("title") or "").strip()
            description = str((item or {}).get("description") or "").strip()
            if title and not any(t["title"].lower() == title.lower() for t in topics):
                topics.append({
                    "title": title[:200],
                    "description": (description or f"Debate: {title}")[:500],
                    "difficulty": diff,
                    "source": "ai",
                })
    except Exception:
        logger.warning("AI GD topic generation failed; returning predefined topics", exc_info=True)

    return topics if topics else get_predefined_gd_topics(diff)


def format_gd_context(turns) -> str:
    """Format the full prior discussion transcript in strict chronological order."""
    if not turns:
        return "No prior turns yet."
    lines = []
    for turn in turns:
        if isinstance(turn, dict):
            rnd = turn.get("round_number", 1)
            speaker = turn.get("speaker", "unknown")
            content = str(turn.get("content") or "").strip()
        else:
            rnd = getattr(turn, "round_number", 1)
            speaker = getattr(turn, "speaker", "unknown")
            content = str(getattr(turn, "content", "") or "").strip()
        if content:
            label = SPEAKER_LABELS.get(speaker, speaker)
            lines.append(f"[Round {rnd}] {label}: {content}")
    return "\n".join(lines) if lines else "No prior turns yet."


def _fallback_agent1(topic_title: str, round_number: int) -> str:
    if round_number <= 1:
        return (
            f"Let's begin our discussion on {topic_title}. "
            f"I strongly believe this brings clear benefits when applied thoughtfully with real-world examples. "
            f"What are your thoughts on how we should approach {topic_title}?"
        )
    return (
        f"Building on what we just discussed about {topic_title}, the practical benefits still stand out, "
        f"especially when clear standards are in place. How do you weigh those advantages?"
    )


def _fallback_agent2(topic_title: str, round_number: int) -> str:
    if round_number <= 1:
        return (
            f"I see your point about {topic_title}, but there is an important counterargument. "
            f"Without addressing the hidden trade-offs and real risks, the optimistic view overlooks key challenges."
        )
    return (
        f"While those points on {topic_title} sound appealing, we also have to challenge the downsides "
        f"and practical limitations raised in this discussion."
    )


def generate_gd_agent1_turn(
    topic_title: str,
    topic_description: str | None,
    difficulty: str,
    round_number: int,
    total_rounds: int,
    history_turns=None,
) -> str:
    """Generate Agent 1's opening argument (Round 1) or contextual follow-up (Round 2+)."""
    diff = normalize_gd_difficulty(difficulty)
    context_text = format_gd_context(history_turns)
    extra_rule = generation_rule(diff)

    system_prompt = (
        "You are AI Agent 1 (Arjun), a constructive, persuasive male panelist in an English Group Discussion. "
        "Speak naturally in 3-4 concise sentences (55-90 words). Present a clear argument with a concrete example. "
        "Never evaluate or score other participants. Return plain spoken English text only."
    )
    if round_number <= 1:
        user_prompt = (
            f"Topic: {topic_title}\n"
            f"Description: {topic_description or topic_title}\n"
            f"Difficulty: {diff} ({_DIFFICULTY_GUIDANCE[diff]})\n"
            f"Round: 1 of {total_rounds}\n"
            "Task: Introduce the topic briefly and present your opening argument with a relevant example."
        )
    else:
        user_prompt = (
            f"Topic: {topic_title}\n"
            f"Description: {topic_description or topic_title}\n"
            f"Difficulty: {diff} ({_DIFFICULTY_GUIDANCE[diff]})\n"
            f"Round: {round_number} of {total_rounds}\n"
            f"Full previous discussion:\n{context_text}\n\n"
            "Task: Respond directly to the points raised by Agent 2 and the Human participant, "
            "and advance your argument with fresh reasoning."
        )
    if extra_rule:
        user_prompt = f"{user_prompt}\n{extra_rule}"

    try:
        reply = _chat(
            system_prompt,
            user_prompt,
            temperature=0.7,
            max_tokens=220,
            operation="gd.agent1_turn",
            module="gd",
            service="groq_gd",
        )
        cleaned = str(reply or "").strip().strip('"')
        return cleaned or _fallback_agent1(topic_title, round_number)
    except Exception:
        logger.warning("Agent 1 GD generation failed; using fallback", exc_info=True)
        return _fallback_agent1(topic_title, round_number)


def generate_gd_agent2_turn(
    topic_title: str,
    topic_description: str | None,
    difficulty: str,
    round_number: int,
    total_rounds: int,
    history_turns=None,
) -> str:
    """Generate Agent 2's opposing counterargument using the complete discussion context."""
    diff = normalize_gd_difficulty(difficulty)
    context_text = format_gd_context(history_turns)
    extra_rule = generation_rule(diff)

    system_prompt = (
        "You are AI Agent 2 (Meera), an analytical, articulate female challenger in an English Group Discussion. "
        "Speak naturally in 3-4 concise sentences (55-90 words). Challenge Agent 1 (and the Human participant in later rounds) "
        "with a strong, respectful counterargument and example. Never evaluate or score participants. "
        "Return plain spoken English text only."
    )
    user_prompt = (
        f"Topic: {topic_title}\n"
        f"Description: {topic_description or topic_title}\n"
        f"Difficulty: {diff} ({_DIFFICULTY_GUIDANCE[diff]})\n"
        f"Round: {round_number} of {total_rounds}\n"
        f"Full discussion so far:\n{context_text}\n\n"
        "Task: Present a strong opposing perspective that directly addresses the previous arguments, "
        "then invite the human participant's view."
    )
    if extra_rule:
        user_prompt = f"{user_prompt}\n{extra_rule}"

    try:
        reply = _chat(
            system_prompt,
            user_prompt,
            temperature=0.7,
            max_tokens=220,
            operation="gd.agent2_turn",
            module="gd",
            service="groq_gd",
        )
        cleaned = str(reply or "").strip().strip('"')
        return cleaned or _fallback_agent2(topic_title, round_number)
    except Exception:
        logger.warning("Agent 2 GD generation failed; using fallback", exc_info=True)
        return _fallback_agent2(topic_title, round_number)
