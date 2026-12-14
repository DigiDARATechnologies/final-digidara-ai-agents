"""Large Mixed Tests are generated as parallel chunks instead of one request.

One request for a 60-question test had to write ~15,000 tokens before a 120 s
timeout and a 16,000-token cap, so big tests intermittently failed with 503.
"""
import hashlib
import threading
import time

import pytest

from backend.app.services import test_question_service as service


def slot(index):
    return {"category": "Quantitative Aptitude", "topic": f"Topic {index}", "difficulty": "Easy"}


def wording(topic):
    """Distinct wording per topic, so the real near-duplicate check passes it."""
    digest = hashlib.sha256(topic.encode()).hexdigest()
    return " ".join(digest[i:i + 8] for i in range(0, 64, 8))


def item(text):
    return {"question": text, "content_hash": f"hash:{text}", "category": "Quantitative Aptitude",
            "topic": "t", "difficulty": "Easy", "options": {}, "correct_answer": "A", "explanation": "e"}


def fake_generator(calls, fail_first_call_for=None, duplicate=None):
    lock = threading.Lock()

    def generate(slots, avoid_questions=None, **_):
        with lock:
            calls.append([s["topic"] for s in slots])
            first = calls.count([s["topic"] for s in slots]) == 1
        if fail_first_call_for and slots[0]["topic"] == fail_first_call_for and first:
            raise ValueError("chunk failed validation")
        def text(s):
            # The repeated wording comes back unless the caller asked to avoid it.
            if duplicate and s["topic"] in duplicate[1] and duplicate[0] not in (avoid_questions or []):
                return duplicate[0]
            return wording(s["topic"])
        questions = [item(text(s)) for s in slots]
        return questions, "gpt-test", {"input_tokens": 10, "output_tokens": 20, "total_tokens": 30}
    return generate


def test_a_small_test_keeps_its_single_request(app, monkeypatch):
    calls = []
    monkeypatch.setattr(service, "generate_questions", fake_generator(calls))
    with app.app_context():
        questions, _, _ = service.generate_question_set([slot(i) for i in range(3)], avoid_questions=[], deadline=time.monotonic() + 60)
    assert len(calls) == 1 and len(questions) == 3


def test_a_ten_question_test_is_written_three_questions_per_request(app, monkeypatch):
    calls = []
    app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 3
    monkeypatch.setattr(service, "generate_questions", fake_generator(calls))
    with app.app_context():
        questions, _, _ = service.generate_question_set([slot(i) for i in range(10)], avoid_questions=[], deadline=time.monotonic() + 60)
    assert sorted(len(c) for c in calls) == [1, 3, 3, 3]
    assert [q["question"] for q in questions] == [wording(f"Topic {i}") for i in range(10)]


def test_a_sixty_question_test_is_twenty_parallel_chunks_in_order(app, monkeypatch):
    calls = []
    app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 3
    monkeypatch.setattr(service, "generate_questions", fake_generator(calls))
    with app.app_context():
        questions, model, usage = service.generate_question_set([slot(i) for i in range(60)], avoid_questions=[], deadline=time.monotonic() + 60)
    assert sorted(len(c) for c in calls) == [3] * 20
    assert [q["question"] for q in questions] == [wording(f"Topic {i}") for i in range(60)]
    assert model == "gpt-test" and usage["total_tokens"] == 600


def test_a_failed_chunk_is_retried_once_instead_of_failing_the_test(app, monkeypatch):
    calls = []
    app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 3
    monkeypatch.setattr(service, "generate_questions", fake_generator(calls, fail_first_call_for="Topic 21"))
    with app.app_context():
        questions, _, _ = service.generate_question_set([slot(i) for i in range(30)], avoid_questions=[], deadline=time.monotonic() + 60)
    assert len(questions) == 30
    assert calls.count(["Topic 21", "Topic 22", "Topic 23"]) == 1
    # The retry keeps the failed slots but rotates them to fresh topics.
    assert len(calls) == 11


def test_source_context_stays_with_slots_across_chunk_retry_and_duplicate_repair(app, monkeypatch):
    calls = []
    app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 3
    prompts = []
    attempts_by_chunk = {}

    def source_aware_generator(slots, avoid_questions=None, generation_purpose=None, **_):
        from backend.app.services.test_generation import _batch_prompt
        prompts.append(_batch_prompt(slots, [], [], "test-batch"))
        batch = [(s["topic"], dict(s["source_context"])) for s in slots]
        calls.append(batch)
        key = tuple(topic for topic, _ in batch)
        attempts_by_chunk[key] = attempts_by_chunk.get(key, 0) + 1
        if key == ("Topic 0", "Topic 1", "Topic 2") and attempts_by_chunk[key] == 1:
            raise ValueError("transient validation failure")

        generated = []
        for slot in slots:
            topic = slot["topic"]
            if topic in {"Topic 0", "Topic 3"} and generation_purpose != "duplicate_repair":
                text = "Repeated source question"
            else:
                text = wording(topic)
            generated.append(item(text))
        return generated, "mocked-llm", {"input_tokens": 1, "output_tokens": 1, "total_tokens": 2}

    monkeypatch.setattr(service, "generate_questions", source_aware_generator)
    source_slots = [
        {
            **slot(index),
            "source_context": {
                "title": f"Lesson {index}",
                "takeaways": [f"Unique lesson evidence {index}"],
            },
        }
        for index in range(6)
    ]

    with app.app_context():
        questions, _, _ = service.generate_question_set(
            source_slots, avoid_questions=[], deadline=time.monotonic() + 60,
        )

    first_chunk_context = [(f"Topic {i}", {"title": f"Lesson {i}", "takeaways": [f"Unique lesson evidence {i}"]}) for i in range(3)]
    duplicate_slot_context = [("Topic 3", {"title": "Lesson 3", "takeaways": ["Unique lesson evidence 3"]})]
    assert calls.count(first_chunk_context) == 2  # original generation plus retry
    assert duplicate_slot_context in calls  # duplicate repair retained the original source
    assert len(questions) == 6
    for prompt in prompts:
        assert "source_id" in prompt
        assert "source_context\"" not in prompt
    first_source_id = prompts[0].split('"source_id":"', 1)[1].split('"', 1)[0]
    retried_first_prompt = next(prompt for prompt in prompts if '"Topic 0"' in prompt)
    assert first_source_id in retried_first_prompt
    assert retried_first_prompt.count("Unique lesson evidence 0") == 1
    repair_prompt = next(prompt for prompt in prompts if '"Topic 3"' in prompt and '"Topic 0"' not in prompt)
    from backend.app.services.test_generation import _prompt_source_representation
    topic_three_source_id = _prompt_source_representation([source_slots[3]])[1][0]["source_id"]
    assert topic_three_source_id in repair_prompt
    assert repair_prompt.count("Unique lesson evidence 3") == 1
    assert "Unique lesson evidence 0" not in repair_prompt


def test_a_chunk_that_fails_twice_still_fails_the_test(app, monkeypatch):
    def always_fail(slots, **_):
        raise ValueError("provider down")
    monkeypatch.setattr(service, "generate_questions", always_fail)
    with app.app_context(), pytest.raises(ValueError):
        service.generate_question_set([slot(i) for i in range(30)], avoid_questions=[], deadline=time.monotonic() + 60)


def test_a_question_repeated_across_chunks_is_replaced(app, monkeypatch):
    calls = []
    app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 3
    # Topic 3 (chunk 1) and Topic 15 (chunk 2) both come back as the same question.
    monkeypatch.setattr(service, "generate_questions", fake_generator(calls, duplicate=("Same question", {"Topic 3", "Topic 15"})))
    with app.app_context():
        questions, _, _ = service.generate_question_set([slot(i) for i in range(20)], avoid_questions=[], deadline=time.monotonic() + 60)
    texts = [q["question"] for q in questions]
    assert texts.count("Same question") == 1
    assert ["Topic 15"] in calls  # first repair keeps the original colliding slot
    assert calls[-1][0] not in {"Topic 3", "Topic 15"}  # stubborn repeats rotate to a fresh topic


def test_a_repeat_that_comes_back_on_its_topic_is_replaced_on_another_topic(app, monkeypatch):
    # Staging load test: regenerating the same topic kept producing the same
    # question, and 6 of 300 tests failed with "still contain a repeated question".
    calls = []

    def stubborn(slots, avoid_questions=None, **_):
        calls.append([s["topic"] for s in slots])
        texts = ["Same question" if s["topic"] in {"Topic 3", "Topic 15"} else wording(s["topic"]) for s in slots]
        return [item(text) for text in texts], "gpt-test", {"input_tokens": 1, "output_tokens": 1, "total_tokens": 2}

    monkeypatch.setattr(service, "generate_questions", stubborn)
    with app.app_context():
        questions, _, _ = service.generate_question_set([slot(i) for i in range(20)], avoid_questions=[], deadline=time.monotonic() + 60)
    assert [q["question"] for q in questions].count("Same question") == 1
    assert calls[-2] == ["Topic 15"]          # first repair: same topic, same question again
    assert calls[-1][0] not in {"Topic 3", "Topic 15"}  # second repair: another topic


TEA = "In a group of 100 people, 60 like tea, 40 like coffee, and 10 like both. How many like only tea?"
CHOCOLATE = "In a group of 150 people, 90 like chocolate, 70 like vanilla, and 30 like both. How many like only vanilla?"


def template_generator(calls, *, fail_repair=False):
    def generate(slots, avoid_questions=None, **_):
        calls.append([s["topic"] for s in slots])
        if len(slots) == 1 and fail_repair:
            raise ValueError("could not write a replacement")
        texts = {"Topic 0": TEA, "Topic 5": CHOCOLATE}
        repaired = len(slots) == 1
        questions = [item(wording(s["topic"]) if repaired else texts.get(s["topic"], wording(s["topic"]))) for s in slots]
        return questions, "gpt-test", {"input_tokens": 10, "output_tokens": 20, "total_tokens": 30}
    return generate


def test_the_same_problem_in_two_chunks_is_replaced(app, monkeypatch):
    calls = []
    monkeypatch.setattr(service, "generate_questions", template_generator(calls))
    with app.app_context():
        app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 5
        questions, _, _ = service.generate_question_set(
            [slot(i) for i in range(10)], avoid_questions=[], deadline=time.monotonic() + 30)
    assert ["Topic 5"] in calls
    assert TEA in [q["question"] for q in questions]
    assert CHOCOLATE not in [q["question"] for q in questions]


def test_a_failed_template_repair_drops_only_the_duplicate_slot(app, monkeypatch):
    monkeypatch.setattr(service, "generate_questions", template_generator([], fail_repair=True))
    with app.app_context():
        app.config["QUESTION_GENERATION_CHUNK_SIZE"] = 5
        questions, _, _ = service.generate_question_set(
            [slot(i) for i in range(10)], avoid_questions=[], deadline=time.monotonic() + 30)
    question_texts = [q["question"] for q in questions]
    assert len(question_texts) == 9
    assert TEA in question_texts
    assert CHOCOLATE not in question_texts
