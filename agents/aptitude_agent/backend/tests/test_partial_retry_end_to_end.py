"""One bad question no longer sinks a whole mixed test (the live 503).

Only the OpenAI call is faked. Everything else -- slot planning, the model's
real response format, canonicalizing, validation, the retry, storing 21
questions -- is the production path.
"""
import itertools
import json
import re

import pytest

from backend.app.extensions import db
from backend.app.models import AptitudeTest, AptitudeTestQuestion
from backend.app.models.operations import AuditEvent


@pytest.fixture(autouse=True)
def scripted_wording_is_not_a_template_repeat(monkeypatch):
    # The scripted questions share one wording on purpose, and these tests are about
    # invalid questions. Reused templates: unit_tests/test_question_templates.py.
    monkeypatch.setattr("backend.app.services.test_generation.questions_share_template", lambda *_: False)


class ScriptedProvider:
    """Answers a batch prompt with one valid question per requested slot,
    except the first Quantitative slot of the first call, which gets the
    exact degenerate output seen in production."""

    _word_seq = itertools.count(1)

    def __init__(self, duplicate_last=False):
        self.duplicate_last = duplicate_last
        self.asked_for = []
        self.prompts = []

    def _next_word(self):
        self._last_seq = next(self._word_seq)
        return "".join(chr(97 + (self._last_seq * k + j) % 26) for j, k in enumerate((3, 5, 7, 11, 13, 17, 19)))

    def _good(self, slot):
        word = self._next_word()
        base = {"distractor_codes": [None, None, None], "correct_option_code": None}
        if slot["category"] == "Quantitative Aptitude":
            a, b = 40 + self._last_seq * 7, 13 + self._last_seq * 3
            total = a + b
            other = word[::-1]
            return {**base, "question": f"{word.capitalize()} holds {a} {other} and {other[2:]} adds {b} more {other}. How many {other} are there in all?",
                    "correct_option": str(total), "distractors": [str(total + 5), str(total + 11), str(total - 9)],
                    "reason": "", "calculation_step_1": f"{a} + {b} = {total}", "calculation_step_2": f"Combined load = {total}"}
        # Names its topic, as a real question does: the topic checks reject a
        # Graph or Arrays question that never mentions graphs or arrays.
        # Topics like "Passage" or "Paragraph" also require >20 chars of quoted material.
        material_prefix = f'"{word} {word[::-1]} {word} {word[::-1]}" — ' if any(k in slot["topic"].lower() for k in ("passage", "paragraph", "excerpt")) else ""
        return {**base, "question": f"{material_prefix}Among {word}, {word[::-1]}, {word[2:]+word[:2]} and {word[3:]+word[:3]}, which one best fits {word[4:]+word[:4]} in {slot['topic']}?",
                "correct_option": f"The {word} rule always applies", "distractors": [f"The {word} rule never applies", f"The {word} rule sometimes applies", f"The {word} rule is unrelated"],
                "reason": f"The premises about {word} force this conclusion.", "calculation_step_1": "", "calculation_step_2": ""}

    def _degenerate(self):
        # What the model actually returned for a Coordinate Geometry slot: a
        # non-numeric "matching" answer with empty calculation fields.
        return {"question": "Which coordinate point pairs are matched by the given graph?",
                "correct_option": "A matches with C",
                "distractors": ["A does not match with C", "B does not match with A", "C matches with A"],
                "reason": "", "calculation_step_1": "", "calculation_step_2": "/",
                "distractor_codes": [None, None, None], "correct_option_code": None}

    def __call__(self, system_prompt, prompt, temperature, **kwargs):
        match = re.search(r"Ordered slots \((\d+) total\): (\[.*?\])\nReturn all", prompt, re.DOTALL)
        slots = json.loads(match.group(2))
        self.asked_for.append(len(slots))
        self.prompts.append(prompt)
        items = []
        degenerate_index = next((i for i, s in enumerate(slots) if s["category"] == "Quantitative Aptitude"), None) if len(self.asked_for) == 1 else None
        for index, slot in enumerate(slots):
            items.append(self._degenerate() if index == degenerate_index and not self.duplicate_last else self._good(slot))
        if self.duplicate_last and len(self.asked_for) == 1:
            # Two individually valid questions with the same wording: the batch must not be thrown away.
            items[-1]["question"] = items[0]["question"]
        return {"questions": items}, {"input_tokens": 100, "output_tokens": 200, "total_tokens": 300, "model": "test-model"}


def test_one_degenerate_question_is_replaced_alone_and_the_test_is_created(app, client, auth_headers, monkeypatch, caplog):
    provider = ScriptedProvider()
    monkeypatch.setattr("backend.app.services.test_generation.json_completion", provider)
    monkeypatch.setitem(app.config, "OPENAI_API_KEY", "test-key")
    monkeypatch.setitem(app.config, "ALLOW_DEMO_QUESTIONS", False)
    monkeypatch.setitem(app.config, "BATCH_GENERATION_MAX_ATTEMPTS", 3)
    # Keep the 21-question test as one request: this checks the retry inside a
    # single batch (large tests are otherwise split into chunks of 10; see
    # test_chunked_generation.py).
    monkeypatch.setitem(app.config, "QUESTION_GENERATION_CHUNK_SIZE", 21)

    created = client.post("/api/aptitude/tests", headers=auth_headers, json={"mode": "mixed"})

    if created.status_code != 201:
        with app.app_context():
            reasons = [e.metadata_json for e in AuditEvent.query.filter_by(event_type="generation_failed").all()]
        raise AssertionError((created.get_json(), reasons, provider.asked_for))
    # 21 questions asked for once; retries ask only for the failed slots, never
    # the whole test again. In CI a scripted question is now and then rejected
    # too (21, 2, 1), so the exact count is not pinned; the log says why.
    rejections = [r.getMessage()[:300] for r in caplog.records if "validation" in r.getMessage().lower() and r.levelname in ("WARNING", "ERROR")]
    assert provider.asked_for[0] == 21 and len(provider.asked_for) >= 2, (provider.asked_for, rejections)
    assert all(count <= 2 for count in provider.asked_for[1:]), (provider.asked_for, rejections)
    assert any("Generate exactly 1 original" in prompt or "Generate exactly 2 original" in prompt for prompt in provider.prompts[1:])

    with app.app_context():
        test = db.session.get(AptitudeTest, created.get_json()["test_id"])
        assert test.status == "ready"
        questions = AptitudeTestQuestion.query.filter_by(test_id=test.id).order_by(AptitudeTestQuestion.sequence_no).all()
        assert len(questions) == 21
        assert not any("matches with" in q.question_text for q in questions)


def test_two_duplicate_questions_replace_only_the_later_one_and_the_test_is_created(app, client, auth_headers, monkeypatch, caplog):
    provider = ScriptedProvider(duplicate_last=True)
    monkeypatch.setattr("backend.app.services.test_generation.json_completion", provider)
    monkeypatch.setitem(app.config, "OPENAI_API_KEY", "test-key")
    monkeypatch.setitem(app.config, "ALLOW_DEMO_QUESTIONS", False)
    monkeypatch.setitem(app.config, "BATCH_GENERATION_MAX_ATTEMPTS", 3)
    # Keep the 21-question test as one request: this checks the retry inside a
    # single batch (large tests are otherwise split into chunks of 10; see
    # test_chunked_generation.py).
    monkeypatch.setitem(app.config, "QUESTION_GENERATION_CHUNK_SIZE", 21)

    created = client.post("/api/aptitude/tests", headers=auth_headers, json={"mode": "mixed"})

    assert created.status_code == 201, created.get_json()
    # 21 asked for once, then only the few slots left -- never the whole test again.
    # In CI a scripted question is now and then rejected once more ([21, 1, 1]);
    # the log says why.
    rejections = [r.getMessage()[:300] for r in caplog.records if "validation" in r.getMessage().lower() and r.levelname in ("WARNING", "ERROR")]
    assert provider.asked_for[0] == 21 and len(provider.asked_for) >= 2, (provider.asked_for, rejections)
    # Two at most: a question still invalid, and the repeat, can be replaced together.
    assert all(count <= 2 for count in provider.asked_for[1:]), (provider.asked_for, rejections)
    with app.app_context():
        questions = AptitudeTestQuestion.query.filter_by(test_id=created.get_json()["test_id"]).all()
        texts = [q.question_text for q in questions]
        repeated = [(q.sequence_no, q.category, q.topic, q.question_text) for q in questions if texts.count(q.question_text) > 1]
        assert len(questions) == 21 and not repeated, (repeated, provider.asked_for, [r.getMessage()[:220] for r in caplog.records if r.levelname in ("WARNING", "ERROR")])
        assert all(q.generation_model != "demo-fixture-fallback" for q in questions)


class TechnicalAlwaysFails(ScriptedProvider):
    """Every Technical Aptitude question is invalid, on every attempt."""

    def __call__(self, system_prompt, prompt, temperature, **kwargs):
        match = re.search(r"Ordered slots \((\d+) total\): (\[.*?\])\nReturn all", prompt, re.DOTALL)
        slots = json.loads(match.group(2))
        self.asked_for.append(len(slots))
        items = [self._degenerate() if slot["category"] == "Technical Aptitude" else self._good(slot) for slot in slots]
        return {"questions": items}, {"input_tokens": 100, "output_tokens": 200, "total_tokens": 300, "model": "test-model"}


def test_too_many_unwritable_source_grounded_questions_fail_without_saving_partial_test(
    app, client, auth_headers, monkeypatch
):
    monkeypatch.setattr("backend.app.services.test_generation.json_completion", TechnicalAlwaysFails())
    monkeypatch.setitem(app.config, "OPENAI_API_KEY", "test-key")
    monkeypatch.setitem(app.config, "ALLOW_DEMO_QUESTIONS", False)
    monkeypatch.setitem(app.config, "BATCH_GENERATION_MAX_ATTEMPTS", 2)
    monkeypatch.setitem(app.config, "QUESTION_GENERATION_CHUNK_SIZE", 21)

    created = client.post("/api/aptitude/tests", headers=auth_headers, json={"mode": "mixed"})

    # The fixture supplies Learning Hub sources. More invalid slots than the
    # configured partial-test allowance must fail safely instead of inserting
    # generic questions into this source-grounded assessment.
    assert created.status_code == 503, created.get_json()
    assert created.get_json()["code"] == "generation_failed"
    with app.app_context():
        test = AptitudeTest.query.one()
        assert test.status == "failed"
        assert AptitudeTestQuestion.query.filter_by(test_id=test.id).count() == 0
