"""A retry replaces only the questions that failed, not the whole batch."""
import pytest
from flask import Flask

from backend.app.services import test_generation

SLOT = {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Medium"}
OPTIONS = {"A": "First", "B": "Second", "C": "Third", "D": "Fourth"}
USAGE = {"input_tokens": 10, "output_tokens": 5, "total_tokens": 15}

Q_MANAGER = "Every manager reviews reports, and Kiran is a manager. Which conclusion must hold?"
Q_CODE = "A code uses the values 180, 195, and 210. Which statement follows?"
Q_CHAIRS = "In a row of five chairs, Meera sits left of Ravi and right of Tara. Who sits in the middle position?"
Q_AGES = "Four friends compare ages; Asha is older than Bala but younger than Charu. Who is the eldest?"


def good(question):
    return {**SLOT, "question": question, "options": dict(OPTIONS), "correct_answer": "A",
            "explanation": "The stated rule shows that the correct option is A."}


def bad(question):
    # Names a different option than the one marked correct: always rejected.
    return {**good(question), "explanation": "The correct option is B."}


class Provider:
    """Scripted json_completion that records what each call asked for."""

    def __init__(self, *responses):
        self.responses = list(responses)
        self.calls = []

    def __call__(self, system_prompt, prompt, temperature, **kwargs):
        schema = kwargs["response_schema"]["properties"]["questions"]
        self.calls.append({"prompt": prompt, "asked_for": schema["minItems"]})
        return ({"questions": self.responses[len(self.calls) - 1]}, dict(USAGE))

    @property
    def asked_for(self):
        return [call["asked_for"] for call in self.calls]


def run(monkeypatch, provider, slots, attempts=3):
    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        return test_generation.generate_questions(slots, max_validation_attempts=attempts)


def test_all_valid_on_the_first_attempt_is_unchanged(monkeypatch):
    provider = Provider([good(Q_MANAGER), good(Q_CODE), good(Q_CHAIRS)])
    questions, _model, usage = run(monkeypatch, provider, [SLOT] * 3)
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CODE, Q_CHAIRS]
    assert provider.asked_for == [3]
    assert usage["validation_attempt_count"] == 1


def test_only_the_failed_slot_is_asked_for_again_and_order_is_preserved(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [good(Q_AGES)],
    )
    questions, _model, usage = run(monkeypatch, provider, [SLOT] * 3)

    assert provider.asked_for == [3, 1]  # the retry asked for one question, not three
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_AGES, Q_CHAIRS]  # replacement keeps slot 2
    assert usage["validation_attempt_count"] == 2
    retry_prompt = provider.calls[1]["prompt"]
    assert "Generate exactly 1 original" in retry_prompt
    # The accepted questions are passed as things to avoid, so a replacement can't repeat them.
    assert Q_MANAGER in retry_prompt and Q_CHAIRS in retry_prompt


def test_several_failures_are_all_replaced_in_one_retry(monkeypatch):
    provider = Provider(
        [bad(Q_MANAGER), good(Q_CODE), bad(Q_CHAIRS)],
        [good(Q_AGES), good("Which day comes two days after Monday, if today is Friday?")],
    )
    questions, _model, _usage = run(monkeypatch, provider, [SLOT] * 3)
    assert provider.asked_for == [3, 2]
    assert [q["question"] for q in questions] == [Q_AGES, Q_CODE, "Which day comes two days after Monday, if today is Friday?"]


def test_a_slot_that_keeps_failing_still_fails_but_only_ever_asks_for_that_slot(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [bad(Q_AGES)],
        [bad(Q_AGES)],
    )
    with pytest.raises(ValueError, match="question 2"):
        run(monkeypatch, provider, [SLOT] * 3, attempts=3)
    # Three attempts, then two rescue attempts on another topic -- each still
    # only for the one failing slot.
    assert provider.asked_for == [3, 1, 1, 1, 1]


def test_a_wrong_count_on_the_retry_is_retried_without_losing_accepted_questions(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [good(Q_AGES), good("Extra question that should not be here at all?")],  # 2 instead of 1
        [good(Q_AGES)],
    )
    questions, _model, _usage = run(monkeypatch, provider, [SLOT] * 3)
    assert provider.asked_for == [3, 1, 1]
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_AGES, Q_CHAIRS]


def test_a_replacement_that_repeats_an_accepted_question_is_asked_for_again_alone(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [good(Q_MANAGER)],  # replacement repeats an accepted question: only the replacement is blamed
        [good(Q_CODE)],
    )
    questions, _model, _usage = run(monkeypatch, provider, [SLOT] * 3)
    assert provider.asked_for == [3, 1, 1]  # never a full 3 again
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CODE, Q_CHAIRS]


def test_two_valid_but_duplicate_questions_replace_only_the_later_one(monkeypatch):
    twin = "Every manager checks reports, and Kiran is a manager. Which conclusion must hold?"
    provider = Provider(
        [good(Q_MANAGER), good(Q_CHAIRS), good(twin)],  # 3 is a paraphrase of 1
        [good(Q_AGES)],
    )
    questions, _model, _usage = run(monkeypatch, provider, [SLOT] * 3)
    assert provider.asked_for == [3, 1]
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CHAIRS, Q_AGES]


def test_a_question_repeating_a_recent_one_is_the_only_one_replaced(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), good(Q_CODE), good(Q_CHAIRS)],
        [good(Q_AGES)],
    )
    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        questions, _model, _usage = test_generation.generate_questions(
            [SLOT] * 3, avoid_questions=["In a row of five chairs, Meera sits left of Ravi and right of Tara. Who sits in the middle?"],
            max_validation_attempts=3,
        )
    assert provider.asked_for == [3, 1]
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CODE, Q_AGES]


def test_offender_selection_prefers_the_fresh_question_and_otherwise_the_later_one():
    def item(text):
        return {"question": text, "content_hash": text, "structural_hash": None}
    twin_a, twin_b = "What is the purpose of RAM?", "What function does RAM perform in a computer?"
    validated = [item(twin_a), item("Which protocol assigns IP addresses on a network?"), item(twin_b)]
    assert test_generation._cross_check_offenders(validated, {0, 1, 2}, [])[0] == {2}  # all fresh: later one
    assert test_generation._cross_check_offenders(validated, {0}, [])[0] == {0}  # only the first is fresh
    assert test_generation._cross_check_offenders(validated, set(), [])[0] == {2}  # neither fresh: later one
    assert test_generation._cross_check_offenders(validated[1:2], {0}, [])[0] == set()


def test_a_single_slot_batch_still_works(monkeypatch):
    provider = Provider([bad(Q_MANAGER)], [good(Q_MANAGER)])
    questions, _model, _usage = run(monkeypatch, provider, [SLOT], attempts=2)
    assert provider.asked_for == [1, 1]
    assert questions[0]["question"] == Q_MANAGER


RECENT_CHAIRS = "In a row of five chairs, Meera sits left of Ravi and right of Tara. Who sits in the middle?"


def run_with_history(monkeypatch, provider, attempts):
    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        return test_generation.generate_questions([SLOT] * 3, avoid_questions=[RECENT_CHAIRS], max_validation_attempts=attempts)


def test_resembling_an_old_question_on_every_attempt_no_longer_fails_the_whole_test(monkeypatch):
    # The live failure: with a long history the model kept resembling a past question, all three
    # attempts were rejected, and the learner got "We could not prepare a quality assessment".
    provider = Provider(
        [good(Q_MANAGER), good(Q_CODE), good(Q_CHAIRS)],
        [good(Q_CHAIRS)],
        [good(Q_CHAIRS)],
    )
    questions, _model, usage = run_with_history(monkeypatch, provider, attempts=3)
    assert provider.asked_for == [3, 1, 1]                      # it still tried to get a fresh one every time
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CODE, Q_CHAIRS]
    assert usage["validation_attempt_count"] == 3


def test_a_fresh_replacement_is_still_preferred_over_accepting_a_resemblance(monkeypatch):
    provider = Provider([good(Q_MANAGER), good(Q_CODE), good(Q_CHAIRS)], [good(Q_AGES)])
    questions, _model, _usage = run_with_history(monkeypatch, provider, attempts=3)
    assert provider.asked_for == [3, 1]
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_CODE, Q_AGES]


def test_duplicates_inside_the_same_test_are_never_accepted(monkeypatch):
    provider = Provider([good(Q_MANAGER), good(Q_CODE), good(Q_CODE)], [good(Q_CODE)])
    with pytest.raises(ValueError, match="duplicate question wording"):
        run(monkeypatch, provider, [SLOT] * 3, attempts=2)


def test_a_resemblance_is_not_accepted_when_a_real_duplicate_is_also_left(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), good(Q_CHAIRS), good(Q_CHAIRS)],   # a recent repeat AND an in-test twin
        [good(Q_CHAIRS), good(Q_CHAIRS)],
    )
    with pytest.raises(ValueError):
        run_with_history(monkeypatch, provider, attempts=2)


def test_offender_reasons_say_which_kind_of_repeat_each_one_is():
    def item(text):
        return {"question": text, "content_hash": text, "structural_hash": None}
    offenders, first, reasons = test_generation._cross_check_offenders(
        [item(Q_MANAGER), item(Q_CHAIRS)], {0, 1}, [RECENT_CHAIRS], return_reasons=True)
    assert offenders == {1} and first == test_generation.RECENT_REPEAT_REASON and reasons == {1: first}
    assert test_generation._cross_check_offenders([item(Q_MANAGER)], {0}, [], return_reasons=True) == (set(), "", {})


def malformed(question):
    # Raw model shape with a missing distractor: rejected while unpacking the
    # response, before validation (like "calculation does not derive correct option").
    return {"question": question, "correct_option": "First", "distractors": ["Second"]}


def test_a_malformed_item_fails_only_its_own_slot(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), malformed(Q_CODE), good(Q_CHAIRS)],
        [good(Q_AGES)],
    )
    questions, _model, _usage = run(monkeypatch, provider, [SLOT] * 3)
    assert provider.asked_for == [3, 1]
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_AGES, Q_CHAIRS]


def test_a_slot_that_keeps_failing_is_filled_with_a_stored_question(monkeypatch):
    """The live 503: one slot never validates. A stored, validated question
    fills it instead of failing the learner's whole test."""
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [bad(Q_AGES)],
        [bad(Q_AGES)],
    )
    asked = []

    def fill(slots, keep):
        asked.append((len(slots), list(keep)))
        return [{**good(Q_AGES), "content_hash": "stored", "structural_hash": None}]

    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        questions, _model, _usage = test_generation.generate_questions([SLOT] * 3, max_validation_attempts=3, fill_missing=fill)
    assert [q["question"] for q in questions] == [Q_MANAGER, Q_AGES, Q_CHAIRS]
    assert asked == [(1, [Q_MANAGER, Q_CHAIRS])]


def test_a_filler_that_finds_nothing_keeps_the_original_failure(monkeypatch):
    provider = Provider(
        [good(Q_MANAGER), bad(Q_CODE), good(Q_CHAIRS)],
        [bad(Q_AGES)],
        [bad(Q_AGES)],
    )
    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context(), pytest.raises(ValueError, match="question 2"):
        test_generation.generate_questions([SLOT] * 3, max_validation_attempts=3, fill_missing=lambda slots, keep: None)


def test_a_repeat_never_survives_when_another_slot_stays_invalid(monkeypatch):
    """The repeat check is skipped on an attempt with an invalid question, so with one
    slot invalid to the end, two copies of a question both used to reach the learner."""
    from backend.app.services.question_validation import validate_generated_item

    provider = Provider([good(Q_MANAGER), bad(Q_CODE), good(Q_MANAGER), good(Q_CHAIRS), good(Q_AGES)])
    asked = []

    def fill(slots, keep):
        asked.append((len(slots), list(keep)))
        return [validate_generated_item(good(text), SLOT) for text in ("A pump fills one tank while a drain empties it. Which outcome follows for the level?",
                                                                       "Three boxes are stacked with the red box lowest. Which box can be on top?")][:len(slots)]

    monkeypatch.setattr(test_generation, "json_completion", provider)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        questions, _model, _usage = test_generation.generate_questions(
            [SLOT] * 5, max_validation_attempts=1, _rescue=False, allow_demo_fallback=False, fill_missing=fill,
        )
    texts = [question["question"] for question in questions]
    assert texts.count(Q_MANAGER) == 1 and len(set(texts)) == 5
    assert asked[0][0] == 2


def test_chunk_retry_rotates_focus_on_source_grounded_slots(monkeypatch):
    import time
    from backend.app.services import test_question_service
    from backend.app.services.question_validation import validate_generated_item

    calls = []
    source = {
        "title": "Ages",
        "takeaways": ["Use ratio and difference over time", "Set equations with present age"],
    }
    sample_texts = iter([
        "A clock gains two minutes each hour. How many minutes does it gain in five hours?",
        "Two trains start from opposite stations and meet after three hours. What is the distance?",
        "A shopkeeper marks a shirt up and offers a discount. What is the net percentage change?",
        "Four friends sit in a row with specific order constraints. Who sits on the far left?",
    ])

    def fake_generate(slots, **kwargs):
        calls.append(([dict(s) for s in slots], kwargs.get("generation_purpose")))
        if kwargs.get("generation_purpose") == "initial" and len(calls) == 1:
            raise ValueError("chunk 1 failed")
        return ([validate_generated_item(good(next(sample_texts)), SLOT) for _ in slots], "test-model", test_question_service.empty_usage())

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        OPENAI_BATCH_TIMEOUT_SECONDS=30,
        QUESTION_GENERATION_CHUNK_SIZE=2,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
    )
    slots = [
        {**SLOT, "source_context": source, "question_focus": "Use ratio and difference over time — Direct application"},
        {**SLOT, "source_context": source, "question_focus": "Set equations with present age — Direct application"},
        {**SLOT, "source_context": source, "question_focus": "Use ratio and difference over time — Reverse solving"},
        {**SLOT, "source_context": source, "question_focus": "Set equations with present age — Reverse solving"},
    ]
    with app.app_context():
        questions, _model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 30,
        )
    assert len(questions) == 4
    retry_call = next(call_slots for call_slots, purpose in calls if purpose == "chunk_retry")
    assert all(isinstance(s, dict) for s in retry_call)
    assert retry_call[0]["question_focus"] != slots[0]["question_focus"]
