"""How much the AI tutor may help, by the learner's level with Coding Practice.

The gateway sends that level in the signed `learner` envelope field
(beginner | medium | hard | professional). The lower the level, the more the
tutor may hand over; at Hard and Professional the learner does the work and
the tutor only assists:

  beginner      spoon-feed: every hint, the exact line, a fix of <= 3 lines
  medium        guide: every hint and the exact line, the fix in words only
  hard          assist: what the task asks, the idea, and the exact wrong
                line -- explained with a question; never steps or code
  professional  strictest: only what the task asks; never the bug itself

The hints form a ladder, one rung per request (a level climbs only its own
rungs: Hard skips Steps, going from Approach straight to Pinpoint):
  1 Understand  what the task asks, its input and output, one example
  2 Approach    the idea in plain words
  3 Steps       numbered steps for the learner's own approach
  4 Pinpoint    the exact place in their code that is wrong, and why

These are server rules, not prompt suggestions: `allowed_hint` caps the rung
and `enforce` removes from any reply (AI or fallback) whatever the level may
not see. Professional assessments switch the tutor off entirely (routes).
"""
from __future__ import annotations

import re
from dataclasses import dataclass

LEVELS = ("beginner", "medium", "hard", "professional")
# Without a signed learner context nothing says the learner is a beginner,
# so the tutor takes the strict side rather than the generous one.
DEFAULT_LEVEL = "hard"

HINT_NAMES = {1: "Understand", 2: "Approach", 3: "Steps", 4: "Pinpoint"}
# Steps and Pinpoint are about the learner's own code: they open only after
# the learner has run their code since the previous hint.
RUN_REQUIRED_FROM_HINT = 3
# Tutor replies per learner per problem per (UTC) day.
DAILY_REPLY_LIMIT = 10


@dataclass(frozen=True)
class TutorPolicy:
    level: str
    ladder: tuple[int, ...]      # the hint rungs this level climbs, in order
    code_lines: int              # most lines of code a reply may carry (0 = none)
    steps: bool                  # numbered step lists allowed
    exact_line: bool             # may name the wrong line (at Pinpoint)
    offer_after_failures: int | None  # "Need a hint?" after this many failed runs; None = only on request
    style: str                   # how the tutor talks at this level (prompt)

    @property
    def max_hint(self) -> int:
        return self.ladder[-1]

    def reached(self, given: int) -> int:
        """The highest of this level's rungs at or below `given` (0 for none)."""
        return max((rung for rung in self.ladder if rung <= given), default=0)

    def next_rung(self, given: int) -> int | None:
        return next((rung for rung in self.ladder if rung > given), None)


POLICIES = {
    "beginner": TutorPolicy(
        "beginner", (1, 2, 3, 4), 3, True, True, 2,
        "The learner is a Beginner: teach step by step in very simple words, as to someone writing their first "
        "programs. Be direct: say exactly what is wrong and what to change. Only at the Pinpoint hint may you put a "
        "fix of at most 3 lines in `code`.",
    ),
    "medium": TutorPolicy(
        "medium", (1, 2, 3, 4), 0, True, True, 3,
        "The learner is at Medium level: guide clearly. You may explain the idea, give steps, and at the Pinpoint "
        "hint name the exact line and why it is wrong, but describe every fix in words. Never write code: `code` "
        "is always null.",
    ),
    "hard": TutorPolicy(
        "hard", (1, 2, 4), 0, False, True, None,
        "The learner is at Hard level: do NOT spoon-feed. The learner does the work; you only assist. Answer "
        "mostly with guiding questions. At the Pinpoint hint you may name the exact wrong line in `focusLine`, "
        "but explain it with a question that makes them find the fix (\"What does line 4 send back?\"); never "
        "say how to fix it, never a list of steps, never code. `steps` is always empty and `code` always null.",
    ),
    "professional": TutorPolicy(
        "professional", (1,), 0, False, False, None,
        "The learner is at Professional level: the strictest assistance. Only help them understand what the task "
        "asks and read their error message, mostly through questions. Never name the bug, never steps, never "
        "code. `steps` is always empty, `focusLine` and `code` always null.",
    ),
}


def learner_level(body) -> str:
    """The learner's level from the gateway's signed `learner` field."""
    learner = body.get("learner") if isinstance(body, dict) else None
    value = str((learner or {}).get("level") or "").strip().lower() if isinstance(learner, dict) else ""
    return value if value in LEVELS else DEFAULT_LEVEL


# A practice problem's difficulty as the level whose rules it is practised under.
DIFFICULTY_LEVEL = {"easy": "beginner", "medium": "medium", "hard": "hard"}
_PRACTICE_RANK = {"beginner": 0, "medium": 1, "hard": 2}
# The hardest practice each level does as its own: Professional has no
# practice problems of its own (it is assessments), so Hard is its own practice.
_OWN_PRACTICE_RANK = {"beginner": 0, "medium": 1, "hard": 2, "professional": 2}


def practice_level(level: str, difficulty) -> str:
    """The level whose rules apply to one practice problem.

    A learner going back to problems BELOW their own practice practises them
    at that problem's level: a Professional or Hard learner on Easy problems
    gets Beginner rules (every hint, no camera), on Medium problems Medium
    rules. Their own practice is unchanged -- a Professional learner on Hard
    problems keeps Professional rules -- and a problem never gets more help
    than the learner's level allows. An unknown level or difficulty keeps the
    learner's level."""
    problem_level = DIFFICULTY_LEVEL.get(str(difficulty or "").strip().lower())
    if problem_level is None or level not in _OWN_PRACTICE_RANK:
        return level
    return problem_level if _PRACTICE_RANK[problem_level] < _OWN_PRACTICE_RANK[level] else level


def signed_level(body) -> str | None:
    """The learner's level only when the gateway signed one (else None)."""
    learner = body.get("learner") if isinstance(body, dict) else None
    value = str((learner or {}).get("level") or "").strip().lower() if isinstance(learner, dict) else ""
    return value if value in LEVELS else None


def policy_for(level: str) -> TutorPolicy:
    return POLICIES.get(level, POLICIES[DEFAULT_LEVEL])


@dataclass(frozen=True)
class HintDecision:
    hint_level: int
    at_limit: bool       # the learner already has the highest hint their level allows
    needs_run: bool      # the next rung needs a run of their code first


def allowed_hint(policy: TutorPolicy, kind: str, given: int, ran_since_last_hint: bool) -> HintDecision:
    """The hint level for this request.

    kind "hint" climbs to the next rung of the level's ladder; "question" is
    answered on the rung the learner has reached (at least Understand) and
    never climbs. `given` is the highest rung given so far -- read against
    today's level, so a learner promoted to Hard loses the rungs Hard does
    not allow."""
    reached = policy.reached(max(given, 0))
    if kind == "question":
        return HintDecision(max(reached, 1), reached >= policy.max_hint, False)
    wanted = policy.next_rung(reached)
    if wanted is None:
        return HintDecision(policy.max_hint, True, False)
    if wanted >= RUN_REQUIRED_FROM_HINT and not ran_since_last_hint:
        return HintDecision(reached, False, True)
    return HintDecision(wanted, wanted >= policy.max_hint, False)


_FENCE = re.compile(r"```.*?(```|$)", re.DOTALL)
_LONG_INLINE = re.compile(r"`[^`\n]{31,}`")
_LIST_MARKER = re.compile(r"^\s*(\d+[.)]|[-*•])\s+", re.MULTILINE)


def _text(value, limit: int, policy: TutorPolicy) -> str:
    """Prose only: code belongs in the `code` field, which has its own rules.
    Fenced blocks always go; at levels without code, long inline code too."""
    text = _FENCE.sub("", str(value or ""))
    if not policy.code_lines:
        text = _LONG_INLINE.sub("(code removed)", text)
    if not policy.steps:
        text = _LIST_MARKER.sub("", text)
    return text.strip()[:limit]


def prose(policy: TutorPolicy, value, limit: int) -> str:
    """Text cut to what the level may see (no code blocks, and at levels
    without code or steps no long inline code or list markers)."""
    return _text(value, limit, policy)


def _code(value, policy: TutorPolicy, hint_level: int) -> str | None:
    if not policy.code_lines or hint_level < 4 or not isinstance(value, str):
        return None
    code = _FENCE.sub(lambda m: m.group(0).strip("`"), value).strip("\n")
    lines = [line for line in code.splitlines() if line.strip()]
    if not lines or len(lines) > policy.code_lines:
        # More than a small fix is no longer a hint: drop it entirely.
        return None
    return "\n".join(line[:200] for line in code.splitlines()[:policy.code_lines * 2]).strip("\n")


def enforce(policy: TutorPolicy, hint_level: int, reply: dict, code_line_count: int) -> dict:
    """The reply with everything this level may not see removed."""
    steps = reply.get("steps") if isinstance(reply.get("steps"), list) else []
    focus = reply.get("focusLine")
    focus_ok = (policy.exact_line and hint_level >= 4 and isinstance(focus, int) and not isinstance(focus, bool)
                and 1 <= focus <= max(code_line_count, 0))
    return {
        "message": _text(reply.get("message"), 1200, policy),
        "steps": [s for s in (_text(step, 300, policy) for step in steps[:5]) if s]
                 if policy.steps and hint_level >= 3 else [],
        "checkQuestion": _text(reply.get("checkQuestion"), 300, policy),
        "focusLine": focus if focus_ok else None,
        "code": _code(reply.get("code"), policy, hint_level),
    }


def describe(policy: TutorPolicy) -> dict:
    """What the frontend needs to draw the tutor for this level."""
    return {
        "level": policy.level,
        "maxHint": policy.max_hint,
        "ladder": list(policy.ladder),
        "hintNames": {str(rung): HINT_NAMES[rung] for rung in policy.ladder},
        "codeAllowed": bool(policy.code_lines),
        "stepsAllowed": policy.steps,
        "offerHintAfterFailures": policy.offer_after_failures,
        "dailyReplyLimit": DAILY_REPLY_LIMIT,
    }
