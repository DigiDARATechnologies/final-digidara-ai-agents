"""Topic-independent question diversity helpers grounded in Learning Hub content."""

from __future__ import annotations

import re

_SPLIT_RE = re.compile(r"[|\r\n]+")
_WHITESPACE_RE = re.compile(r"\s+")
_WORD_RE = re.compile(r"[a-z0-9]+")

# Structural/linguistic cues for whether a concept supports a given generic lens.
_RELATIONAL_RE = re.compile(
    r"(?:=|\b(?:equals|divided|multiply|ratio|rate|percent|percentage|change|total|sum|average|"
    r"probability|if|when|implies|leads to|produces|results in|increases|decreases|convert|from|to)\b)",
    re.IGNORECASE,
)
_CONSTRAINT_RE = re.compile(
    r"\b(?:not|never|only|unless|except|instead|unlike|must|cannot|always|difference|between|"
    r"without|minimum|maximum|at least|at most|before|after)\b",
    re.IGNORECASE,
)


def _clean_text(value: object) -> str:
    return _WHITESPACE_RE.sub(" ", str(value or "")).strip()


def _dedupe_concepts(items: list[str]) -> list[str]:
    seen_keys: list[set[str]] = []
    unique: list[str] = []
    for item in items:
        cleaned = _clean_text(item)
        if not cleaned:
            continue
        tokens = set(_WORD_RE.findall(cleaned.casefold()))
        if not tokens:
            continue
        # Skip exact or near-identical duplicates already extracted.
        if any(tokens == existing or (len(tokens) >= 4 and tokens.issubset(existing)) for existing in seen_keys):
            continue
        seen_keys.append(tokens)
        unique.append(cleaned)
    return unique


def extract_lesson_concepts(source_context: dict | None) -> list[str]:
    """Extract distinct concept statements from Learning Hub source_context fields.

    Uses only ``takeaways``, ``formulas``, and ``example`` from ``source_context``.
    Returns an empty list when no usable content is present.
    """
    if not isinstance(source_context, dict) or not source_context:
        return []

    raw_concepts: list[str] = []

    takeaways = source_context.get("takeaways")
    if isinstance(takeaways, list):
        for entry in takeaways:
            text = _clean_text(entry)
            if text:
                raw_concepts.append(text)
    elif isinstance(takeaways, str) and takeaways.strip():
        for part in _SPLIT_RE.split(takeaways):
            text = _clean_text(part)
            if text:
                raw_concepts.append(text)

    formulas = source_context.get("formulas")
    if isinstance(formulas, str) and formulas.strip():
        for part in _SPLIT_RE.split(formulas):
            text = _clean_text(part)
            if text:
                raw_concepts.append(text)

    example = source_context.get("example")
    if isinstance(example, str) and example.strip():
        snippet = _clean_text(example)
        if snippet:
            raw_concepts.append(f"Method from lesson example (use a fresh scenario and new numbers): {snippet[:140]}")

    return _dedupe_concepts(raw_concepts)


def _lenses_for_concept(concept: str, concept_count: int, concept_index: int = 1) -> list[str]:
    """Return only valid, topic-independent question-framing lenses for one concept."""
    # Refer to the lesson concept by position instead of copying its text.
    # The source excerpt is already present once in the prompt; repeating it
    # in every slot's focus metadata wastes input tokens on retries and batches.
    tag = f"lesson concept {concept_index}"
    lenses = [
        f"Direct application ({tag})",
        f"Applied scenario ({tag})",
    ]
    if _RELATIONAL_RE.search(concept):
        lenses.append(f"Reverse reasoning ({tag})")
    if concept_count >= 2:
        lenses.append(f"Comparison ({tag})")
    if _CONSTRAINT_RE.search(concept) or len(concept.split()) >= 6:
        lenses.append(f"Misconception/edge check ({tag})")
    return lenses


def build_focus_pool(source_context: dict | None) -> list[str]:
    """Build an ordered list of valid, lesson-grounded question focus instructions."""
    concepts = extract_lesson_concepts(source_context)
    if not concepts:
        return []

    lenses_by_concept = [
        _lenses_for_concept(concept, len(concepts), index)
        for index, concept in enumerate(concepts, start=1)
    ]
    max_lenses = max(len(lenses) for lenses in lenses_by_concept)

    # Interleave across concepts first so every distinct concept is covered before
    # a second framing lens is used for the same concept.
    pool: list[str] = []
    for lens_index in range(max_lenses):
        for lenses in lenses_by_concept:
            if lens_index < len(lenses):
                pool.append(lenses[lens_index])
    return pool


TOPIC_SCENARIO_ANGLES: dict[str, tuple[str, ...]] = {
    "discounts": (
        "successive discounts",
        "reverse percentage / find marked price from selling price",
        "discount plus profit margin",
        "marked-price vs selling-price comparison",
        "bulk purchase tiered discount",
    ),
    "profit & loss": (
        "find cost price from selling price and loss/profit %",
        "profit on a bulk purchase and per-unit resale",
        "successive markup and discount",
        "marked-price vs selling-price comparison",
        "two-item combined profit or loss",
    ),
    "simple interest": (
        "find simple interest or total amount",
        "find principal from interest and time",
        "find rate of interest or time period",
        "compare two different simple-interest investments",
    ),
    "compound interest": (
        "find compound amount after multiple years",
        "find principal from compound amount",
        "compare compound interest vs simple interest difference",
        "half-yearly or quarterly compounding",
    ),
    "percentages": (
        "percentage increase or decrease word problem",
        "reverse percentage / find original value",
        "successive percentage changes",
        "percentage share comparison between two quantities",
    ),
    "ratio & proportion": (
        "split a total in a given ratio",
        "combine two ratios (A:B and B:C)",
        "ratio change after adding or removing items",
        "direct or inverse proportion word problem",
    ),
    "time & work": (
        "combined work rate of two or three workers",
        "worker leaves partway through the job",
        "pipes filling and emptying a tank",
        "efficiency ratio comparison",
    ),
    "fractions & decimals": (
        "identify unique terminating decimal fraction",
        "repeating decimal to fraction conversion",
        "fraction comparison or ordering",
        "applied decimal/fraction measurement problem",
    ),
    "surds & indices": (
        "laws of exponents word problem",
        "simplify nested radical or surd expression",
        "solve for unknown exponent",
        "scientific notation / power comparison",
    ),
    "coding-decoding": (
        "fixed letter shift cipher (+n or -n)",
        "opposite-letter substitution (Atbash A<->Z)",
        "letter-to-alphabet-position numbers (A=1 to Z=26, hyphenated)",
        "reversed word or block-reversal coding",
        "symbol or pair-swap substitution",
    ),
}

_GENERIC_SCENARIO_ANGLES: tuple[str, ...] = (
    "direct forward calculation",
    "reverse calculation / find original input",
    "two-step comparison scenario",
    "multi-entity rate or allocation problem",
    "applied real-world constraint scenario",
)


def assign_repeated_topic_focuses(slots: list[dict]) -> list[dict]:
    """Assign distinct scenario angles via question_focus when a topic repeats in the same test."""
    counts: dict[str, int] = {}
    for slot in slots:
        topic_key = str(slot.get("topic") or "").strip().casefold()
        if topic_key:
            counts[topic_key] = counts.get(topic_key, 0) + 1
    seen: dict[str, int] = {}
    for slot in slots:
        if slot.get("question_focus"):
            continue
        topic_key = str(slot.get("topic") or "").strip().casefold()
        if not topic_key or counts.get(topic_key, 0) <= 1:
            continue
        pool = TOPIC_SCENARIO_ANGLES.get(topic_key, _GENERIC_SCENARIO_ANGLES)
        idx = seen.get(topic_key, 0)
        slot["question_focus"] = pool[idx % len(pool)]
        seen[topic_key] = idx + 1
    return slots


def assign_question_focuses(slots: list[dict]) -> list[dict]:
    """Assign distinct supported question_focus values across slots with source_context."""
    pools_by_key: dict[str, list[str]] = {}
    used_counts: dict[str, int] = {}

    for slot in slots:
        source_context = slot.get("source_context")
        if not isinstance(source_context, dict) or not source_context:
            continue
        key = "|".join(
            [
                _clean_text(source_context.get("title")),
                _clean_text(source_context.get("formulas")),
                _clean_text(source_context.get("example")),
                ";".join(_clean_text(t) for t in (source_context.get("takeaways") or [])),
            ]
        )
        pool = pools_by_key.get(key)
        if pool is None:
            pool = build_focus_pool(source_context)
            pools_by_key[key] = pool
        if not pool:
            continue
        index = used_counts.get(key, 0)
        slot["question_focus"] = pool[index % len(pool)]
        used_counts[key] = index + 1
    return slots


def rotate_slot_focus(slot: dict, used_focuses: set[str] | list[str] | tuple[str, ...] = ()) -> str | None:
    """Return and apply a different supported question_focus for a retry/repair slot."""
    source_context = slot.get("source_context")
    pool = build_focus_pool(source_context)
    if not pool:
        return None

    current = slot.get("question_focus")
    blocked = {str(item) for item in used_focuses if item}
    if current:
        blocked.add(str(current))

    for candidate in pool:
        if candidate not in blocked:
            slot["question_focus"] = candidate
            return candidate

    # All distinct focuses in the pool have been tried; advance round-robin.
    if current in pool:
        next_focus = pool[(pool.index(current) + 1) % len(pool)]
    else:
        next_focus = pool[0]
    slot["question_focus"] = next_focus
    return next_focus
