import time
from types import SimpleNamespace

import pytest
from flask import Flask

from backend.app.services import ai_service, test_generation, test_question_service
from backend.app.services.question_validation import validate_generated_item


def _quant_item(question, correct_option, distractors, step_1, step_2, topic="Ages"):
    return {
        "question": question,
        "correct_option": correct_option,
        "distractors": distractors,
        "reason": "",
        "calculation_step_1": step_1,
        "calculation_step_2": step_2,
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Quantitative Aptitude",
        "topic": topic,
        "difficulty": "Easy",
    }


def test_repair_before_reject_sets_correct_option_when_step2_matches_one_option():
    slot = {"category": "Quantitative Aptitude", "topic": "Ages", "difficulty": "Easy"}
    item = _quant_item(
        "The average age of three siblings is 18 years. The youngest is 12. What is the combined age of the other two?",
        "24 years",
        ["30 years", "42 years", "18 years"],
        "Total age = 18 * 3 = 54 years",
        "Combined age of other two = 54 - 12 = 42 years",
    )
    repaired = test_generation._canonicalize_batch_item(item, slot)
    assert repaired["options"][repaired["correct_answer"]] == "42 years"


def test_repair_before_reject_rejects_when_step2_matches_zero_or_multiple_options():
    slot = {"category": "Quantitative Aptitude", "topic": "Ages", "difficulty": "Easy"}
    zero_match = _quant_item(
        "A mixture has 4L at $15 and 6L at $25. What is the cost per liter?",
        "$20",
        ["$18", "$22", "$24"],
        "Total = 60 + 150 = 210",
        "Cost per liter = 210 / 10 = $21",
    )
    with pytest.raises(ValueError, match="quantitative calculation does not derive correct option"):
        test_generation._canonicalize_batch_item(zero_match, slot)

    multi_match = _quant_item(
        "What is 10 + 5?",
        "20",
        ["15", "15.0", "25"],
        "Sum = 10 + 5",
        "Final value = 15",
    )
    with pytest.raises(ValueError, match="quantitative calculation does not derive correct option"):
        test_generation._canonicalize_batch_item(multi_match, slot)


def test_partial_progress_chunk_retry_only_retries_failed_slots(monkeypatch):
    source = {
        "title": "Ages",
        "takeaways": ["Use ratio and difference over time", "Set equations with present age"],
    }
    valid_q = validate_generated_item(
        {
            "category": "Logical Reasoning",
            "topic": "Syllogism",
            "difficulty": "Medium",
            "question": "All apples are fruits. Some fruits are sweet. Which conclusion follows?",
            "options": {
                "A": "Some apples are sweet",
                "B": "All fruits are apples",
                "C": "No apples are sweet",
                "D": "Some fruits are apples",
            },
            "correct_answer": "D",
            "explanation": "Since all apples are fruits, some fruits are definitely apples. Answer = Some fruits are apples.",
        },
        {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Medium"},
    )
    replacement_q = validate_generated_item(
        {
            "category": "Logical Reasoning",
            "topic": "Odd One Out",
            "difficulty": "Medium",
            "question": "Which word does not belong to the group: Rose, Tulip, Oak, Lily?",
            "options": {"A": "Rose", "B": "Tulip", "C": "Oak", "D": "Lily"},
            "correct_answer": "C",
            "explanation": "Rose, Tulip, and Lily are flowers, while Oak is a tree. Answer = Oak.",
        },
        {"category": "Logical Reasoning", "topic": "Odd One Out", "difficulty": "Medium"},
    )

    calls = []

    def fake_generate(chunk_slots, **kwargs):
        calls.append(([dict(s) for s in chunk_slots], kwargs.get("generation_purpose")))
        if kwargs.get("generation_purpose") == "initial" and len(calls) == 1:
            err = ValueError("slot 2 failed")
            err.accepted_questions = {0: valid_q}
            err.accumulated_usage = test_question_service.empty_usage()
            raise err
        if kwargs.get("generation_purpose") == "chunk_retry":
            return [replacement_q], "test-model", test_question_service.empty_usage()
        other_q = validate_generated_item(
            {
                "category": "Logical Reasoning",
                "topic": "Number Series",
                "difficulty": "Medium",
                "question": "What comes next in the series: 2, 6, 12, 20, 30, ?",
                "options": {"A": "36", "B": "40", "C": "42", "D": "44"},
                "correct_answer": "C",
                "explanation": "Differences are 4, 6, 8, 10, so next difference is 12 and 30 + 12 = 42. Answer = 42.",
            },
            {"category": "Logical Reasoning", "topic": "Number Series", "difficulty": "Medium"},
        )
        return [other_q], "test-model", test_question_service.empty_usage()

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        SLOT_FALLBACK_MAX_FAILURES=3,
        ALLOW_PARTIAL_TEST=True,
        PARTIAL_TEST_MAX_DROPPED=2,
        OPENAI_BATCH_TIMEOUT_SECONDS=30,
        QUESTION_GENERATION_CHUNK_SIZE=2,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
    )
    slots = [
        {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Medium", "source_context": source, "question_focus": "Use ratio and difference over time — Direct application"},
        {"category": "Logical Reasoning", "topic": "Odd One Out", "difficulty": "Medium", "source_context": source, "question_focus": "Set equations with present age — Direct application"},
        {"category": "Logical Reasoning", "topic": "Number Series", "difficulty": "Medium"},
    ]
    with app.app_context():
        questions, _model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 30,
        )
    assert len(questions) == 3
    assert questions[0]["question"] == valid_q["question"]
    retry_slots = next(s for s, purpose in calls if purpose == "chunk_retry")
    assert len(retry_slots) == 1
    assert retry_slots[0]["question_focus"] != slots[1]["question_focus"]


def test_graceful_partial_test_allows_one_dropped_slot(monkeypatch):
    valid_q1 = validate_generated_item(
        {
            "category": "Logical Reasoning",
            "topic": "Syllogism",
            "difficulty": "Medium",
            "question": "All cats are animals. Some animals are wild. Which follows?",
            "options": {"A": "Some animals are cats", "B": "All animals are cats", "C": "No cats are wild", "D": "All wild are cats"},
            "correct_answer": "A",
            "explanation": "Since all cats are animals, some animals are cats. Answer = Some animals are cats.",
        },
        {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Medium"},
    )
    valid_q2 = validate_generated_item(
        {
            "category": "Logical Reasoning",
            "topic": "Odd One Out",
            "difficulty": "Medium",
            "question": "Which number does not belong: 2, 4, 6, 9?",
            "options": {"A": "2", "B": "4", "C": "6", "D": "9"},
            "correct_answer": "D",
            "explanation": "2, 4, and 6 are even numbers, while 9 is odd. Answer = 9.",
        },
        {"category": "Logical Reasoning", "topic": "Odd One Out", "difficulty": "Medium"},
    )

    def fake_generate(chunk_slots, **kwargs):
        if kwargs.get("generation_purpose") == "initial" and len(chunk_slots) == 2:
            err = ValueError("slot 2 failed")
            err.accepted_questions = {0: valid_q1}
            err.accumulated_usage = test_question_service.empty_usage()
            raise err
        if kwargs.get("generation_purpose") == "chunk_retry":
            err = ValueError("still failing")
            err.accepted_questions = {}
            err.accumulated_usage = test_question_service.empty_usage()
            raise err
        return [valid_q2], "test-model", test_question_service.empty_usage()

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        SLOT_FALLBACK_MAX_FAILURES=3,
        ALLOW_PARTIAL_TEST=True,
        PARTIAL_TEST_MAX_DROPPED=1,
        OPENAI_BATCH_TIMEOUT_SECONDS=30,
        QUESTION_GENERATION_CHUNK_SIZE=2,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
    )
    slots = [
        {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Medium"},
        {"category": "Logical Reasoning", "topic": "Number Series", "difficulty": "Medium"},
        {"category": "Logical Reasoning", "topic": "Odd One Out", "difficulty": "Medium"},
    ]
    with app.app_context():
        questions, _model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 30,
        )
    assert len(questions) == 2
    assert [q["question"] for q in questions] == [valid_q1["question"], valid_q2["question"]]


def test_rate_limit_exponential_backoff_and_error_codes(monkeypatch):
    with ai_service._circuit_lock:
        ai_service._circuits.clear()

    err_no_header = ai_service.AIProviderError("rate_limit", "429", True, 429, None)
    t0 = time.monotonic()
    ai_service._rate_limited("test-model", err_no_header)
    wait_1 = ai_service._circuits["test-model"]["open_until"] - t0
    ai_service._rate_limited("test-model", err_no_header)
    wait_2 = ai_service._circuits["test-model"]["open_until"] - t0
    assert wait_2 > wait_1

    err_with_header = ai_service.AIProviderError("rate_limit", "429", True, 429, "7.5")
    ai_service._rate_limited("other-model", err_with_header)
    assert ai_service._circuits["other-model"]["open_until"] - time.monotonic() >= 7.0

    assert ai_service.provider_error_code(err_no_header) == "RATE_LIMITED"
    assert ai_service.provider_error_code(ai_service.AIProviderError("invalid_json", "bad", True, 400)) == "BAD_JSON"
    assert ai_service.provider_error_code(ai_service.AIProviderError("deadline_exceeded", "timeout", True)) == "LLM_TIMEOUT"


def test_different_bag_ball_probability_questions_are_not_near_duplicates():
    from backend.app.services.question_validation import questions_are_near_duplicates

    q1 = "A bag contains 4 red balls and 6 blue balls. What is the probability of drawing a red ball?"
    q2 = "A bag contains 3 red balls and 5 green balls. What is the probability of drawing a red ball?"
    assert not questions_are_near_duplicates(q1, q2)


def test_slot_accepts_recent_concept_repeat_on_last_attempt_after_two_failures(monkeypatch):
    recent = "In a row of five chairs, Meera sits left of Ravi and right of Tara. Who sits in the middle?"
    slot = {"category": "Logical Reasoning", "topic": "Coding-Decoding", "difficulty": "Easy"}

    def lr_item(question, answer, distractors, reason):
        return {
            "question": question,
            "correct_option": answer,
            "distractors": distractors,
            "reason": reason,
            "calculation_step_1": "",
            "calculation_step_2": "",
            "question_code": None,
            "correct_option_code": None,
            "distractor_codes": [None, None, None],
            "category": "Logical Reasoning",
            "topic": "Coding-Decoding",
            "difficulty": "Easy",
        }

    q1 = lr_item(
        "A project manager schedules four code reviews before testing. Which task runs last?",
        "Testing",
        ["Code review", "Planning", "Design"],
        "Testing runs after all four code reviews are completed in sequence.",
    )
    q2 = lr_item(
        "Each file in an archive has a unique checksum tag. Which property guarantees uniqueness?",
        "Checksum tag",
        ["File size", "Folder name", "Creation date"],
        "Each file has a unique checksum tag, which uniquely identifies its contents.",
    )
    q_repeat = lr_item(
        "In a row of five chairs, Meera sits to the left of Ravi and to the right of Tara. Who is in the middle?",
        "Meera",
        ["Ravi", "Tara", "Cannot be determined"],
        "With Tara left of Meera and Ravi right of Meera, Meera occupies the middle chair.",
    )

    responses = [
        {"questions": [q1, q2, q_repeat]},
        {"questions": [q_repeat]},
        {"questions": [q_repeat]},
    ]
    calls = []

    def fake_completion(system_prompt, prompt, temperature=0, **kwargs):
        calls.append(len(calls))
        return responses.pop(0), {
            "model": "test-model",
            "input_tokens": 100,
            "output_tokens": 50,
            "total_tokens": 150,
            "provider_calls": [],
        }

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        questions, _model, _usage = test_generation.generate_questions(
            [slot] * 3, avoid_questions=[recent], max_validation_attempts=3
        )
    assert len(questions) == 3
    assert len(calls) == 3


def test_rate_limited_with_accepted_questions_allows_partial_test(monkeypatch):
    slots = [
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"}
        for _ in range(5)
    ]
    valid_items = [
        _quant_item(
            f"What is {10 + i * 5}% of 200?",
            f"{20 + i * 10}",
            [f"{15 + i * 10}", f"{25 + i * 10}", f"{30 + i * 10}"],
            f"{10 + i * 5}% of 200 = {20 + i * 10}",
            f"Final value = {20 + i * 10}",
            topic="Percentages",
        )
        for i in range(4)
    ]
    invalid_item = _quant_item(
        "What is 50% of 80?",
        "99",
        ["30", "40", "50"],
        "50% of 80 = 40",
        "Final value = 40",
        topic="Percentages",
    )
    # Use a 0-match invalid item so repair does not fix it on attempt 1.
    invalid_item["distractors"] = ["30", "35", "50"]

    attempt_num = {"count": 0}

    def fake_completion(system_prompt, prompt, temperature=0, **kwargs):
        attempt_num["count"] += 1
        if attempt_num["count"] == 1:
            return {"questions": valid_items + [invalid_item]}, {
                "model": "test-model",
                "input_tokens": 100,
                "output_tokens": 50,
                "total_tokens": 150,
                "provider_calls": [],
            }
        raise ai_service.AIProviderError("rate_limit", "429 TPM limit", True, 429, "5")

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=5,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        SLOT_FALLBACK_MAX_FAILURES=3,
        BATCH_GENERATION_DEADLINE_SECONDS=60,
        OPENAI_BATCH_TIMEOUT_SECONDS=20,
        ALLOW_PARTIAL_TEST=True,
        PARTIAL_TEST_MAX_DROPPED=2,
    )
    with app.app_context():
        questions, model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 60, test_id="test-partial-rl"
        )
    assert len(questions) == 4
    assert model == "test-model"


def test_request_id_read_from_environ_and_not_none():
    app = Flask(__name__)
    with app.test_request_context("/api/aptitude/tests", method="POST"):
        from flask import request
        request.environ["aptitude.request_id"] = "req-env-999"
        assert test_generation._current_request_id() == "req-env-999"


def test_recent_exclusions_capped_at_10_in_prompt_and_logs(monkeypatch, caplog):
    import json
    import logging

    slots = [{"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"}]
    avoid_35 = [f"Sample past question number {i} about percentages?" for i in range(35)]
    captured_prompts = []

    def fake_completion(system_prompt, prompt, temperature=0, **kwargs):
        captured_prompts.append(prompt)
        return {
            "questions": [
                _quant_item(
                    "A shirt priced at $80 is discounted by 25%. What is the sale price?",
                    "$60",
                    ["$55", "$65", "$70"],
                    "25% of 80 = 20",
                    "Sale price = 80 - 20 = $60",
                    topic="Percentages",
                )
            ]
        }, {
            "model": "test-model",
            "input_tokens": 100,
            "output_tokens": 50,
            "total_tokens": 150,
            "provider_calls": [],
        }

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with caplog.at_level(logging.INFO):
        with app.app_context():
            questions, _model, _usage = test_generation.generate_questions(slots, avoid_questions=avoid_35)

    assert len(questions) == 1
    assert len(captured_prompts) == 1
    marker = "- Recent questions to avoid: "
    line = [l for l in captured_prompts[0].splitlines() if l.startswith(marker)][0]
    sent_exclusions = json.loads(line[len(marker):-1])
    assert len(sent_exclusions) == 10
    assert any("recent_exclusions=10 history_exclusions=35" in rec.message for rec in caplog.records)


def test_schema_allows_empty_or_na_calculation_steps_for_verbal():
    slot = {"category": "Verbal Ability", "topic": "Active & Passive Voice", "difficulty": "Easy"}
    schema = test_generation._batch_response_schema([slot])
    item_props = schema["properties"]["questions"]["items"]["properties"]
    assert "minLength" not in item_props["calculation_step_1"]
    assert "minLength" not in item_props["calculation_step_2"]

    verbal_item = {
        "question": "Choose the passive voice form of: 'The chef cooked a delicious meal.'",
        "correct_option": "A delicious meal was cooked by the chef.",
        "distractors": [
            "A delicious meal is cooked by the chef.",
            "The chef was cooking a delicious meal.",
            "A delicious meal had been cooked by the chef.",
        ],
        "reason": "Simple past active 'cooked' changes to 'was cooked' with the object becoming the subject.",
        "calculation_step_1": "",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Verbal Ability",
        "topic": "Active & Passive Voice",
        "difficulty": "Easy",
    }
    canonical = test_generation._canonicalize_batch_item(verbal_item, slot)
    validated = validate_generated_item(canonical, slot)
    assert "N/A" not in validated["explanation"]


def test_python_floor_div_and_modulo_expression_evaluates_correctly():
    slot = {"category": "Technical Aptitude", "topic": "Operators & Expressions", "difficulty": "Easy"}
    item = {
        "question": "In Python, what is the result of 23 // 5 + 23 % 5?",
        "correct_option": "7",
        "distractors": ["6", "8", "28"],
        "reason": "Floor division 23 // 5 evaluates to 4 and modulo 23 % 5 evaluates to 3, giving 4 + 3 = 7.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Technical Aptitude",
        "topic": "Operators & Expressions",
        "difficulty": "Easy",
    }
    canonical = test_generation._canonicalize_batch_item(item, slot)
    validated = validate_generated_item(canonical, slot)
    assert validated["options"][validated["correct_answer"]] == "7"


def test_dev_chunk_gap_sleeps_between_sequential_chunks(monkeypatch):
    slots = [
        {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"}
        for _ in range(10)
    ]
    sleep_calls = []
    monkeypatch.setattr(test_question_service.time, "sleep", lambda sec: sleep_calls.append(sec))
    monkeypatch.setattr(test_question_service, "_cross_chunk_duplicates", lambda generated, templates=False: [])

    def fake_generate(chunk, chunk_id="chunk-0001", **kwargs):
        chunk_num = int(chunk_id.split("-")[-1])
        items = [
            _quant_item(
                f"Chunk {chunk_num} item {idx}: what is {10 + chunk_num * 10 + idx}% of 200?",
                f"{(10 + chunk_num * 10 + idx) * 2}",
                [f"{(10 + chunk_num * 10 + idx) * 2 - 4}", f"{(10 + chunk_num * 10 + idx) * 2 + 4}", f"{(10 + chunk_num * 10 + idx) * 2 + 8}"],
                f"{10 + chunk_num * 10 + idx}% of 200 = {(10 + chunk_num * 10 + idx) * 2}",
                f"Final value = {(10 + chunk_num * 10 + idx) * 2}",
                topic=s["topic"],
            )
            for idx, s in enumerate(chunk)
        ]
        canonical = [
            validate_generated_item(test_generation._canonicalize_batch_item(item, s), s)
            for item, s in zip(items, chunk)
        ]
        return canonical, "test-model", ai_service.empty_usage()

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=5,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
        DEV_CHUNK_GAP_SECONDS=20,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        SLOT_FALLBACK_MAX_FAILURES=3,
        OPENAI_BATCH_TIMEOUT_SECONDS=20,
        ALLOW_PARTIAL_TEST=True,
        PARTIAL_TEST_MAX_DROPPED=2,
    )
    with app.app_context():
        questions, _model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=[], deadline=time.monotonic() + 120, test_id="test-gap"
        )
    assert len(questions) == 10
    assert sleep_calls == [20]


def test_invalid_json_400_retries_with_bad_json_without_rate_limit_rounds(monkeypatch):
    import httpx
    from openai import BadRequestError

    with ai_service._circuit_lock:
        ai_service._circuits.clear()

    def make_bad_request():
        req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
        resp = httpx.Response(400, request=req)
        return BadRequestError("json_validate_failed", response=resp, body={"error": {"code": "json_validate_failed"}})

    calls = {"count": 0}
    sleep_calls = []
    monkeypatch.setattr(ai_service.time, "sleep", lambda sec: sleep_calls.append(sec))

    class FakeCompletions:
        def create(self, **kwargs):
            calls["count"] += 1
            if calls["count"] < 3:
                raise make_bad_request()
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content='{"questions": []}'))],
                usage=SimpleNamespace(prompt_tokens=10, completion_tokens=5, total_tokens=15),
                model="test-model",
            )

    fake_client = SimpleNamespace(chat=SimpleNamespace(completions=FakeCompletions()))
    monkeypatch.setattr(ai_service, "client", lambda timeout=None: fake_client)

    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        OPENAI_FALLBACK_MODELS=(),
        OPENAI_TIMEOUT_SECONDS=10,
        OPENAI_CIRCUIT_FAILURE_THRESHOLD=5,
        OPENAI_CIRCUIT_COOLDOWN_SECONDS=90,
        OPENAI_JSON_MAX_COMPLETION_TOKENS=2048,
    )
    with app.app_context():
        payload, usage = ai_service.json_completion("sys", "usr")
        assert payload == {"questions": []}
        assert usage["provider_attempt_count"] == 3
        assert sleep_calls == []

        calls["count"] = 0

        class AlwaysBadCompletions:
            def create(self, **kwargs):
                calls["count"] += 1
                raise make_bad_request()

        fake_client_bad = SimpleNamespace(chat=SimpleNamespace(completions=AlwaysBadCompletions()))
        monkeypatch.setattr(ai_service, "client", lambda timeout=None: fake_client_bad)
        with pytest.raises(ai_service.AIProviderError) as exc_info:
            ai_service.json_completion("sys", "usr")
        assert exc_info.value.kind == "invalid_json"
        assert exc_info.value.error_code == "BAD_JSON"
        assert exc_info.value.provider_attempt_count == 3
        assert sleep_calls == []


def test_verbal_antonym_opposite_in_meaning_is_accepted():
    slot = {"category": "Verbal Ability", "topic": "Antonyms", "difficulty": "Easy"}
    item = {
        "question": "Select the word that is opposite in meaning to 'lucid'.",
        "correct_option": "obscure",
        "distractors": ["clear", "bright", "vivid"],
        "reason": "Obscure means not clear or hidden, which is the direct opposite of lucid, meaning clear and easy to understand.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Verbal Ability",
        "topic": "Antonyms",
        "difficulty": "Easy",
    }
    canonical = test_generation._canonicalize_batch_item(item, slot)
    validated = validate_generated_item(canonical, slot)
    assert validated["options"][validated["correct_answer"]] == "obscure"

    syn_slot = {"category": "Verbal Ability", "topic": "Synonyms", "difficulty": "Easy"}
    syn_item = {
        **item,
        "question": "Select the word that has a similar meaning to 'lucid'.",
        "correct_option": "clear",
        "distractors": ["obscure", "vague", "murky"],
        "reason": "Clear has the same meaning as lucid, whereas the other options mean unclear.",
        "topic": "Synonyms",
    }
    syn_validated = validate_generated_item(test_generation._canonicalize_batch_item(syn_item, syn_slot), syn_slot)
    assert syn_validated["options"][syn_validated["correct_answer"]] == "clear"


def test_numeric_pattern_ignores_list_markers_and_syllogism_structural_hash(monkeypatch):
    from backend.app.services.question_validation import numeric_pattern, structural_hash

    assert numeric_pattern("Consider the following statements: 1) All roses are flowers. 2) All flowers need water.") == []
    assert numeric_pattern("Statement 1: All cats are mammals. Statement 2: Some pets (a) and (i) are cats. There are 5 cats and 3 dogs.") == ["number:3", "number:5"]

    q_roses = "Consider the following statements: 1) All roses are flowers. 2) All flowers need water. Which of the following conclusions is logically valid?"
    q_cats = "Consider the following statements: 1) All cats are mammals. 2) All mammals are animals. Which of the following conclusions is logically valid?"
    assert structural_hash(q_roses, "Logical Reasoning", "Syllogism") is None
    assert structural_hash(q_cats, "Logical Reasoning", "Syllogism") is None

    slot = {"category": "Logical Reasoning", "topic": "Syllogism", "difficulty": "Easy"}
    item_roses = {
        "question": q_roses,
        "correct_option": "All roses need water.",
        "distractors": ["Some roses do not need water.", "All water are roses.", "Some flowers are roses."],
        "reason": "Since every rose is a flower and every flower needs water, every rose needs water.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Logical Reasoning",
        "topic": "Syllogism",
        "difficulty": "Easy",
    }
    item_cats = {
        "question": q_cats,
        "correct_option": "All cats are animals",
        "distractors": ["All animals are cats", "Some animals are cats", "No cats are animals"],
        "reason": "Since every cat is a mammal and every mammal is an animal, every cat must be an animal.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Logical Reasoning",
        "topic": "Syllogism",
        "difficulty": "Easy",
    }
    item_pens = {
        "question": "Some pens are books, and no book is a paper. Which conclusion follows?",
        "correct_option": "Some pens are not papers.",
        "distractors": ["All pens are papers.", "No pen is a book.", "All papers are pens."],
        "reason": "The pens that are books cannot be papers because no book is a paper.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Logical Reasoning",
        "topic": "Syllogism",
        "difficulty": "Easy",
    }
    responses = [{"questions": [item_roses, item_cats]}, {"questions": [item_pens]}]
    monkeypatch.setattr(
        test_generation,
        "json_completion",
        lambda *args, **kwargs: (responses.pop(0), {"model": "test-model", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150, "provider_calls": []}),
    )
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        questions, _model, _usage = test_generation.generate_questions([slot, slot], avoid_questions=[])
    assert len(questions) == 2


def test_short_math_expression_stems_for_allowed_topics():
    surds_slot = {"category": "Quantitative Aptitude", "topic": "Surds & Indices", "difficulty": "Easy"}
    simp_slot = {"category": "Quantitative Aptitude", "topic": "Simplification", "difficulty": "Easy"}

    eval_item = _quant_item(
        "Evaluate (2^3 x 2^-5) / 2^-2.",
        "1",
        ["2", "4", "8"],
        "2^3 x 2^-5 = 2^-2",
        "2^-2 / 2^-2 = 1",
        topic="Surds & Indices",
    )
    validated_eval = validate_generated_item(
        test_generation._canonicalize_batch_item(eval_item, surds_slot), surds_slot
    )
    assert validated_eval["options"][validated_eval["correct_answer"]] == "1"

    sqrt_item = _quant_item(
        "Simplify (sqrt27 x sqrt3) / 9.",
        "1",
        ["3", "9", "27"],
        "sqrt27 x sqrt3 = sqrt81 = 9",
        "9 / 9 = 1",
        topic="Surds & Indices",
    )
    validated_sqrt = validate_generated_item(
        test_generation._canonicalize_batch_item(sqrt_item, surds_slot), surds_slot
    )
    assert validated_sqrt["options"][validated_sqrt["correct_answer"]] == "1"

    unicode_sqrt_item = _quant_item(
        "Simplify (√27 × √3) ÷ 9.",
        "1",
        ["3", "9", "27"],
        "√27 × √3 = 9",
        "9 ÷ 9 = 1",
        topic="Simplification",
    )
    validated_unicode = validate_generated_item(
        test_generation._canonicalize_batch_item(unicode_sqrt_item, simp_slot), simp_slot
    )
    assert validated_unicode["options"][validated_unicode["correct_answer"]] == "1"

    # Truly incomplete stems must still be rejected.
    for bad_stem in ("Evaluate", "Simplify (2 +", "Find the value"):
        bad_item = _quant_item(
            bad_stem,
            "1",
            ["2", "3", "4"],
            "1 + 0 = 1",
            "Final value = 1",
            topic="Simplification",
        )
        canonical_bad = test_generation._canonicalize_batch_item(bad_item, simp_slot)
        with pytest.raises(ValueError, match="question is incomplete or too short|question or explanation too short"):
            validate_generated_item(canonical_bad, simp_slot)

    # Same short stem under a topic not in the allowed list must still be rejected.
    other_slot = {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"}
    other_item = _quant_item(
        "Simplify (√27 × √3) ÷ 9.",
        "1",
        ["3", "9", "27"],
        "√27 × √3 = 9",
        "9 ÷ 9 = 1",
        topic="Percentages",
    )
    with pytest.raises(ValueError, match="question is incomplete or too short"):
        validate_generated_item(test_generation._canonicalize_batch_item(other_item, other_slot), other_slot)

    # Short stem with a wrong correct_option must still be rejected by calculation checks.
    wrong_answer_item = _quant_item(
        "Simplify (sqrt27 x sqrt3) / 9.",
        "9",
        ["3", "27", "81"],
        "sqrt27 x sqrt3 = sqrt81",
        "Final value = 1",
        topic="Surds & Indices",
    )
    with pytest.raises(ValueError, match="quantitative calculation does not derive correct option"):
        test_generation._canonicalize_batch_item(wrong_answer_item, surds_slot)


def test_schema_removes_question_maxlength_and_validator_accepts_412_chars():
    slot = {"category": "Analytical Reasoning", "topic": "Intermediate Caselets", "difficulty": "Easy"}
    schema = test_generation._batch_response_schema([slot])
    assert "maxLength" not in schema["properties"]["questions"]["items"]["properties"]["question"]

    stem_412 = ("A retail store tracked sales across four quarters in detail: " + "Q1 120, Q2 150, Q3 180, Q4 210. " * 14).strip()[:411] + "?"
    assert 400 < len(stem_412) <= 600
    item_412 = {
        "question": stem_412,
        "correct_option": "660",
        "distractors": ["600", "640", "700"],
        "reason": "Summing all four quarters 120 + 150 + 180 + 210 gives 660 total units sold.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Analytical Reasoning",
        "topic": "Intermediate Caselets",
        "difficulty": "Easy",
    }
    validated = validate_generated_item(test_generation._canonicalize_batch_item(item_412, slot), slot)
    assert len(validated["question"]) == 412

    item_610 = {**validated, "question": stem_412 + " " + "extra " * 35}
    assert len(item_610["question"]) > 600
    with pytest.raises(ValueError, match="question exceeds 600 characters"):
        validate_generated_item(item_610, slot)


def test_chunk_2_prompt_contains_chunk_1_concept_keys_within_10_cap(monkeypatch):
    import json

    slots = [
        {"category": "Quantitative Aptitude", "topic": f"Topic {i}", "difficulty": "Easy", "question_focus": f"focus-{i}"}
        for i in range(10)
    ]
    # Use valid configured topics so validate_generated_item accepts them.
    valid_topics = ["Percentages", "Profit & Loss", "Simple Interest", "Compound Interest", "Average", "Ratio & Proportion", "Time & Work", "Discounts", "Number Systems", "LCM & HCF"]
    for idx, s in enumerate(slots):
        s["topic"] = valid_topics[idx]

    history_12 = [f"History question {i} about arithmetic?" for i in range(12)]
    captured_prompts = []

    def fake_completion(system_prompt, prompt, temperature=0, **kwargs):
        captured_prompts.append(prompt)
        chunk_idx = len(captured_prompts) - 1
        base = chunk_idx * 5
        items = [
            _quant_item(
                f"In scenario {base + i}, what is {10 + base + i}% of 200?",
                f"{(10 + base + i) * 2}",
                [f"{(10 + base + i) * 2 - 4}", f"{(10 + base + i) * 2 + 4}", f"{(10 + base + i) * 2 + 8}"],
                f"{10 + base + i}% of 200 = {(10 + base + i) * 2}",
                f"Final value = {(10 + base + i) * 2}",
                topic=slots[base + i]["topic"],
            )
            for i in range(5)
        ]
        return {"questions": items}, {
            "model": "test-model",
            "input_tokens": 100,
            "output_tokens": 50,
            "total_tokens": 150,
            "provider_calls": [],
        }

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    monkeypatch.setattr(test_question_service, "_cross_chunk_duplicates", lambda generated, templates=False: [])
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=5,
        QUESTION_GENERATION_PARALLEL_CHUNKS=1,
        DEV_CHUNK_GAP_SECONDS=0,
        BATCH_GENERATION_MAX_ATTEMPTS=3,
        SLOT_FALLBACK_MAX_FAILURES=3,
        OPENAI_BATCH_TIMEOUT_SECONDS=20,
        ALLOW_PARTIAL_TEST=True,
        PARTIAL_TEST_MAX_DROPPED=2,
    )
    with app.app_context():
        questions, _model, _usage = test_question_service.generate_question_set(
            slots, avoid_questions=history_12, deadline=time.monotonic() + 60, test_id="test-c1-keys"
        )

    assert len(questions) == 10
    assert len(captured_prompts) == 2
    marker = "- Recent questions to avoid: "
    line_c2 = [l for l in captured_prompts[1].splitlines() if l.startswith(marker)][0]
    c2_exclusions = json.loads(line_c2[len(marker):-1])
    assert len(c2_exclusions) == 10
    # First 5 entries in chunk 2's exclusions must be chunk 1's concept keys (topic + focus + stem).
    for i in range(5):
        assert valid_topics[i] in c2_exclusions[i]
        assert f"focus-{i}" in c2_exclusions[i]
        assert f"In scenario {i}" in c2_exclusions[i]


def test_bad_json_empty_failed_generation_logs_internal_code_and_attempt(monkeypatch, caplog):
    import logging
    import httpx
    from openai import BadRequestError

    with ai_service._circuit_lock:
        ai_service._circuits.clear()

    def make_empty_failed_gen():
        req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
        resp = httpx.Response(400, request=req)
        return BadRequestError(
            "Error code: 400 - {'error': {'code': 'json_validate_failed', 'failed_generation': ''}}",
            response=resp,
            body={"error": {"code": "json_validate_failed", "failed_generation": ""}},
        )

    class AlwaysEmptyBadCompletions:
        def create(self, **kwargs):
            raise make_empty_failed_gen()

    monkeypatch.setattr(ai_service, "client", lambda timeout=None: SimpleNamespace(chat=SimpleNamespace(completions=AlwaysEmptyBadCompletions())))
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        OPENAI_FALLBACK_MODELS=(),
        OPENAI_TIMEOUT_SECONDS=10,
        OPENAI_CIRCUIT_FAILURE_THRESHOLD=5,
        OPENAI_CIRCUIT_COOLDOWN_SECONDS=90,
        OPENAI_JSON_MAX_COMPLETION_TOKENS=2048,
    )
    with caplog.at_level(logging.WARNING):
        with app.app_context():
            with pytest.raises(ai_service.AIProviderError) as exc_info:
                ai_service.json_completion("sys", "usr")
    assert exc_info.value.error_code == "BAD_JSON"
    assert any("internal_code=BAD_JSON" in rec.message and "attempt=1" in rec.message and "empty_failed_generation=True" in rec.message for rec in caplog.records)


def test_strict_topic_pool_accepts_learning_hub_topics_not_in_static_config(monkeypatch):
    from backend.app.services import topic_selection_service

    monkeypatch.setattr(topic_selection_service, "_recent_history_row", lambda learner_id, category: None)
    app = Flask(__name__)
    with app.app_context():
        selected = topic_selection_service.select_topics_for_attempt(
            "learner-1",
            "Computer Fundamentals",
            "Beginner",
            10,
            topic_pool=["Operating Systems Overview", "Memory Hierarchy"],
            strict_topic_pool=True,
        )
        assert len(selected) == 10
        assert set(selected).issubset({"Operating Systems Overview", "Memory Hierarchy"})

        with pytest.raises(ValueError, match="No Learning Hub source is mapped"):
            topic_selection_service.select_topics_for_attempt(
                "learner-1",
                "Computer Fundamentals",
                "Beginner",
                10,
                topic_pool=[],
                strict_topic_pool=True,
            )


def test_python_multiple_results_expression_is_accepted():
    slot = {"category": "Technical Aptitude", "topic": "Programming Fundamentals", "difficulty": "Easy", "technical_skill": "Python"}
    item = {
        "question": "In Python, what are the results of the expressions 17 // 5 and 17 % 5?",
        "correct_option": "3 and 2",
        "distractors": ["3 and 1", "2 and 3", "4 and 2"],
        "reason": "The // operator performs floor division, giving 3, while % returns the remainder, which is 2.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Technical Aptitude",
        "topic": "Programming Fundamentals",
        "difficulty": "Easy",
    }
    validated = validate_generated_item(test_generation._canonicalize_batch_item(item, slot), slot)
    assert validated["options"][validated["correct_answer"]] == "3 and 2"


def test_sql_questions_without_literal_skill_word_are_accepted():
    slot = {"category": "Technical Aptitude", "topic": "SQL Queries & Joins", "difficulty": "Easy", "technical_skill": "SQL"}
    orders_item = {
        "question": "Given tables Orders(order_id, cust_id) and Customers(cust_id, cust_name), which query lists only orders that have a corresponding customer?",
        "correct_option": "SELECT o.order_id, c.cust_name FROM Orders o INNER JOIN Customers c ON o.cust_id = c.cust_id;",
        "distractors": [
            "SELECT o.order_id, c.cust_name FROM Orders o LEFT JOIN Customers c ON o.cust_id = c.cust_id;",
            "SELECT o.order_id, c.cust_name FROM Orders o RIGHT JOIN Customers c ON o.cust_id = c.cust_id;",
            "SELECT o.order_id, c.cust_name FROM Orders o FULL OUTER JOIN Customers c ON o.cust_id = c.cust_id;",
        ],
        "reason": "INNER JOIN returns rows only when the join condition matches in both tables.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Technical Aptitude",
        "topic": "SQL Queries & Joins",
        "difficulty": "Easy",
    }
    sales_item = {
        "question": "In a table Sales(sale_id, amount), which SELECT clause adds a sequential rank to each row based on amount descending?",
        "correct_option": "ROW_NUMBER() OVER (ORDER BY amount DESC)",
        "distractors": [
            "COUNT(*) OVER (ORDER BY amount DESC)",
            "SUM(amount) OVER (ORDER BY amount DESC)",
            "GROUP BY amount DESC",
        ],
        "reason": "ROW_NUMBER assigns a unique sequential number to each row according to the ORDER BY clause.",
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Technical Aptitude",
        "topic": "SQL Queries & Joins",
        "difficulty": "Easy",
    }
    v1 = validate_generated_item(test_generation._canonicalize_batch_item(orders_item, slot), slot)
    v2 = validate_generated_item(test_generation._canonicalize_batch_item(sales_item, slot), slot)
    assert "INNER JOIN" in v1["options"][v1["correct_answer"]]
    assert "ROW_NUMBER" in v2["options"][v2["correct_answer"]]


def test_scaled_max_tokens_cap_and_output_too_long_retry(monkeypatch, caplog):
    import logging

    slot = {"category": "Quantitative Aptitude", "topic": "Percentages", "difficulty": "Easy"}
    seen_max_tokens = []
    valid_payload = {
        "questions": [
            _quant_item(
                "What is 15% of 240?",
                "36",
                ["24", "30", "45"],
                "(15 * 240) / 100 = 36",
                "Final value = 36",
                topic="Percentages",
            )
        ]
    }
    calls = {"n": 0}

    def fake_completion(system_prompt, prompt, temperature=0, **kwargs):
        seen_max_tokens.append(kwargs.get("maximum_tokens"))
        calls["n"] += 1
        if calls["n"] == 1:
            return valid_payload, {
                "model": "test-model",
                "input_tokens": 1800,
                "output_tokens": 1500,
                "total_tokens": 3300,
                "finish_reason": "length",
                "response_truncated": True,
                "provider_calls": [],
            }
        return valid_payload, {
            "model": "test-model",
            "input_tokens": 1800,
            "output_tokens": 450,
            "total_tokens": 2250,
            "finish_reason": "stop",
            "response_truncated": False,
            "provider_calls": [],
        }

    monkeypatch.setattr(test_generation, "json_completion", fake_completion)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="test-model",
        ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_TOKENS_PER_SLOT=1500,
        QUESTION_GENERATION_MIN_COMPLETION_TOKENS=1500,
        QUESTION_GENERATION_MAX_COMPLETION_TOKENS=16000,
    )
    with caplog.at_level(logging.WARNING):
        with app.app_context():
            assert test_generation._max_completion_tokens_for_slots(1) == 1500
            assert test_generation._max_completion_tokens_for_slots(5) == 7500
            questions, _model, _usage = test_generation.generate_questions([slot], avoid_questions=[], max_validation_attempts=3)
    assert len(questions) == 1
    assert seen_max_tokens == [1500, 1500]
    assert any(
        "internal_code=OUTPUT_TOO_LONG" in rec.message
        and "slots=1" in rec.message
        and "max_tokens=1500" in rec.message
        and "output_tokens=1500" in rec.message
        for rec in caplog.records
    )


def test_rejects_raw_latex_and_accepts_plain_text_repeating_decimal():
    slot = {"category": "Quantitative Aptitude", "topic": "Fractions & Decimals", "difficulty": "Easy"}
    latex_item = _quant_item(
        "What fraction is equal to the repeating decimal 0.\\overline{47}?",
        "47/99",
        ["47/999", "47/9", "94/99"],
        "Repeating block = 47, length 2 -> denominator = 99",
        "Fraction = 47/99",
        topic="Fractions & Decimals",
    )
    with pytest.raises(ValueError, match="raw LaTeX"):
        validate_generated_item(test_generation._canonicalize_batch_item(latex_item, slot), slot)

    dollar_latex = _quant_item(
        "Evaluate $\\frac{1}{2}$ + $\\frac{1}{4}$ as a fraction.",
        "3/4",
        ["1/2", "1/4", "1"],
        "1/2 + 1/4 = 2/4 + 1/4",
        "Final value = 3/4",
        topic="Fractions & Decimals",
    )
    with pytest.raises(ValueError, match="raw LaTeX"):
        validate_generated_item(test_generation._canonicalize_batch_item(dollar_latex, slot), slot)

    plain_item = _quant_item(
        "What fraction is equal to the repeating decimal 0.474747... (47 repeating)?",
        "47/99",
        ["47/999", "47/9", "94/99"],
        "Repeating block = 47, length 2 -> denominator = 99",
        "Fraction = 47/99",
        topic="Fractions & Decimals",
    )
    validated = validate_generated_item(test_generation._canonicalize_batch_item(plain_item, slot), slot)
    assert validated["options"][validated["correct_answer"]] == "47/99"

    currency_item = _quant_item(
        "A shirt costs $15 and a jacket costs $25. What is their total cost?",
        "$40",
        ["$30", "$35", "$45"],
        "15 + 25 = 40",
        "Total cost = $40",
        topic="Fractions & Decimals",
    )
    validated_currency = validate_generated_item(test_generation._canonicalize_batch_item(currency_item, slot), slot)
    assert validated_currency["options"][validated_currency["correct_answer"]] == "$40"


def test_coding_decoding_validator_rejects_inconsistent_and_accepts_valid():
    slot = {"category": "Logical Reasoning", "topic": "Coding-Decoding", "difficulty": "Easy"}

    def cd_item(question, correct, distractors, reason):
        return {
            "question": question,
            "correct_option": correct,
            "distractors": distractors,
            "reason": reason,
            "calculation_step_1": "N/A",
            "calculation_step_2": "N/A",
            "question_code": None,
            "correct_option_code": None,
            "distractor_codes": [None, None, None],
            "category": "Logical Reasoning",
            "topic": "Coding-Decoding",
            "difficulty": "Easy",
        }

    # Wrong 1: BAT -> 219 / CAT -> 312
    bad_bat = cd_item(
        "In a certain code, if 'BAT' is coded as '219', what is the code for 'CAT'?",
        "312",
        ["213", "214", "215"],
        "Each letter corresponds to its position in the alphabet: C=3, A=1, T=20. Thus, the code is 312.",
    )
    with pytest.raises(ValueError, match="coding-decoding example is inconsistent"):
        validate_generated_item(test_generation._canonicalize_batch_item(bad_bat, slot), slot)

    # Wrong 2: APPLE -> ZKOVO / BANANA -> YZMZMZ (opposite-letter mismatch)
    bad_apple = cd_item(
        "In a certain code, if 'APPLE' is coded as 'ZKOVO', how is 'BANANA' coded?",
        "YZMZMZ",
        ["YBMZMB", "YBNMZB", "ZBNMZB"],
        "The code involves reversing the alphabet positions of the letters to find its coded counterpart.",
    )
    with pytest.raises(ValueError, match="coding-decoding example is inconsistent"):
        validate_generated_item(test_generation._canonicalize_batch_item(bad_apple, slot), slot)

    # Valid 1: HELLO -> KHOOR, CODE -> FRGH (+3 shift)
    good_shift = cd_item(
        'In a secret alphabetic code, each letter is shifted forward by the same number of positions. The word "HELLO" becomes "KHOOR". Using the same shift, what is the coded form of the word "CODE"?',
        "FRGH",
        ["BNCF", "GSHI", "FGRH"],
        "The shift from H to K is three positions forward; applying +3 to CODE gives FRGH.",
    )
    v_shift = validate_generated_item(test_generation._canonicalize_batch_item(good_shift, slot), slot)
    assert v_shift["options"][v_shift["correct_answer"]] == "FRGH"

    # Valid 2: GSV XLWV -> THE CODE (opposite-letter decoding)
    good_atbash = cd_item(
        "In a code where each alphabet letter is replaced by its opposite (A↔Z, B↔Y, …), the coded phrase 'GSV XLWV' appears. What is the original phrase?",
        "THE CODE",
        ["THE CAGE", "THE COPE", "THE DOVE"],
        "Each letter is replaced by its opposite alphabet counterpart, so GSV XLWV decodes to THE CODE.",
    )
    v_atbash = validate_generated_item(test_generation._canonicalize_batch_item(good_atbash, slot), slot)
    assert v_atbash["options"][v_atbash["correct_answer"]] == "THE CODE"

    # Valid 3: FISH -> 6-9-19-8, BIRD -> 2-9-18-4 (letter positions)
    good_pos = cd_item(
        "In a certain code, 'FISH' is coded as '6-9-19-8'. How is 'BIRD' coded?",
        "2-9-18-4",
        ["3-10-19-5", "1-9-18-4", "2-8-18-4"],
        "Each letter corresponds to its position in the alphabet: B=2, I=9, R=18, D=4.",
    )
    v_pos = validate_generated_item(test_generation._canonicalize_batch_item(good_pos, slot), slot)
    assert v_pos["options"][v_pos["correct_answer"]] == "2-9-18-4"

    # Unknown scheme must still be accepted without false positives.
    unknown_scheme = cd_item(
        "In a custom symbol code, 'SUN' is coded as 'S1U2N3' and 'MOON' is coded as 'M4O5O5N3'. How is 'SON' coded?",
        "S1O5N3",
        ["S1O4N3", "S2O5N3", "S1O5N2"],
        "Taking the matching code for S (S1), O (O5), and N (N3) yields S1O5N3.",
    )
    v_unknown = validate_generated_item(test_generation._canonicalize_batch_item(unknown_scheme, slot), slot)
    assert v_unknown["options"][v_unknown["correct_answer"]] == "S1O5N3"


def test_repeated_coding_decoding_slots_get_distinct_focus_angles():
    slots = test_generation.build_category_slots(
        "Logical Reasoning",
        "Beginner",
        ["Coding-Decoding", "Coding-Decoding", "Coding-Decoding", "Number Series", "Syllogism"],
    )
    cd_focuses = [s.get("question_focus") for s in slots if s["topic"] == "Coding-Decoding"]
    assert len(cd_focuses) == 6
    assert all(cd_focuses)
    assert len(set(cd_focuses[:5])) == 5


def test_repeated_topics_receive_distinct_scenario_angles_at_slot_planning():
    slots = test_generation.build_category_slots(
        "Quantitative Aptitude",
        "Beginner",
        ["Discounts", "Profit & Loss", "Discounts", "Profit & Loss", "Discounts"],
    )
    discount_focuses = [s.get("question_focus") for s in slots if s["topic"] == "Discounts"]
    profit_focuses = [s.get("question_focus") for s in slots if s["topic"] == "Profit & Loss"]
    assert len(discount_focuses) == 6
    assert all(discount_focuses)
    assert len(set(discount_focuses[:5])) == 5
    assert len(profit_focuses) == 4
    assert all(profit_focuses)
    assert len(set(profit_focuses)) == 4


def test_select_topics_spreads_across_distinct_topics_instead_of_repeating_preferred(monkeypatch):
    from backend.app.services import topic_selection_service

    monkeypatch.setattr(topic_selection_service, "_recent_history_row", lambda learner_id, category: None)
    pool = [
        "Percentages", "Profit & Loss", "Discounts", "Simple Interest", "Compound Interest",
        "Average", "Ratio & Proportion", "Time & Work", "Number Systems", "LCM & HCF",
    ]
    app = Flask(__name__)
    with app.app_context():
        selected = topic_selection_service.select_topics_for_attempt(
            "learner-1",
            "Quantitative Aptitude",
            "Beginner",
            10,
            topic_pool=pool,
            preferred_topics=["Discounts", "Profit & Loss"],
            strict_topic_pool=True,
        )
    assert len(selected) == 10
    assert len(set(selected)) == 10
    assert {"Discounts", "Profit & Loss"}.issubset(set(selected))


def test_template_duplicate_retry_count_tracked_and_logged(monkeypatch, caplog):
    import logging

    slot = {"category": "Quantitative Aptitude", "topic": "Discounts", "difficulty": "Easy"}
    q1 = _quant_item(
        "A laptop is marked at $720 and sold after a 15% discount. What is the selling price?",
        "612",
        ["540", "600", "630"],
        "Discount = 720 * 15 / 100 = 108",
        "Selling price = 720 - 108 = 612",
        topic="Discounts",
    )
    q_dup = _quant_item(
        "A smartphone is marked at $850 and sold after a 12% discount. What is the selling price?",
        "748",
        ["740", "752", "758"],
        "Discount = 850 * 12 / 100 = 102",
        "Selling price = 850 - 102 = 748",
        topic="Discounts",
    )
    q_distinct = _quant_item(
        "After two successive discounts of 10% and 20% on a $500 coat, what is the final selling price?",
        "360",
        ["350", "370", "400"],
        "After 10%: 500 * 0.9 = 450",
        "After 20%: 450 * 0.8 = 360",
        topic="Discounts",
    )
    responses = [{"questions": [q1, q_dup]}, {"questions": [q_distinct]}]
    monkeypatch.setattr(
        test_generation,
        "json_completion",
        lambda *args, **kwargs: (
            responses.pop(0),
            {"model": "test-model", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150, "provider_calls": []},
        ),
    )
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with caplog.at_level(logging.INFO):
        with app.app_context():
            questions, _model, usage = test_generation.generate_questions([slot, slot], avoid_questions=[], max_validation_attempts=3)
    assert len(questions) == 2
    assert usage["template_duplicate_retry_count"] == 1
    assert any("template_duplicate_retries=1" in rec.message for rec in caplog.records)


def _blood_relations_item(question, correct, distractors, reason, topic="Blood Relations"):
    return {
        "question": question,
        "correct_option": correct,
        "distractors": distractors,
        "reason": reason,
        "calculation_step_1": "N/A",
        "calculation_step_2": "N/A",
        "question_code": None,
        "correct_option_code": None,
        "distractor_codes": [None, None, None],
        "category": "Logical Reasoning",
        "topic": topic,
        "difficulty": "Easy",
    }


def test_in_test_duplicate_not_accepted_on_attempt_3(monkeypatch):
    import pytest

    slot = {"category": "Logical Reasoning", "topic": "Blood Relations", "difficulty": "Easy"}
    repeated = _blood_relations_item(
        "A is the brother of B. C is the sister of A. D is the mother of B. How is C related to D?",
        "Daughter",
        ["Son", "Niece", "Cousin"],
        "C is A's sister and D is A's mother, so C is D's daughter.",
    )
    history_repeat = _blood_relations_item(
        "Maya is the mother of Ravi. Ravi is the father of Neha. How is Maya related to Neha?",
        "Grandmother",
        ["Mother", "Aunt", "Sister"],
        "Maya is Ravi's mother and Ravi is Neha's father, so Maya is Neha's grandmother.",
    )
    calls = {"count": 0}

    def fake_json_completion(*args, **kwargs):
        calls["count"] += 1
        # Two past-history matches first exercise the history relaxation counter;
        # the last result is an in-test collision and must still be rejected.
        item = history_repeat if calls["count"] < 3 else repeated
        return ({"questions": [item]}, {
            "model": "test-model", "input_tokens": 100, "output_tokens": 50,
            "total_tokens": 150, "provider_calls": [],
        })

    monkeypatch.setattr(test_generation, "json_completion", fake_json_completion)
    app = Flask(__name__)
    app.config.update(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False)
    with app.app_context():
        # In-test duplicate must NEVER be accepted on attempt 3.
        with pytest.raises(ValueError, match="repeats an in-test question concept"):
            test_generation.generate_questions(
                [slot],
                avoid_questions=[history_repeat["question"]],
                in_test_questions=[repeated["question"]],
                max_validation_attempts=3,
                allow_demo_fallback=False,
                _rescue=False,
            )
        assert calls["count"] == 3
        calls["count"] = 0
        # Past-history match IS still accepted on attempt 3.
        monkeypatch.setattr(test_generation, "json_completion", lambda *args, **kwargs: (
            {"questions": [history_repeat]},
            {"model": "test-model", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150, "provider_calls": []},
        ))
        questions, _, _ = test_generation.generate_questions(
            [slot],
            avoid_questions=[history_repeat["question"]],
            in_test_questions=[],
            max_validation_attempts=3,
            allow_demo_fallback=False,
            _rescue=False,
        )
        assert len(questions) == 1


def _make_six_slot_collision_setup(monkeypatch):
    from backend.app.services import test_question_service

    slots = [
        {"category": "Logical Reasoning", "topic": "Blood Relations", "difficulty": "Easy"}
        for _ in range(6)
    ]
    q_dup = _blood_relations_item(
        "A is the brother of B. C is the sister of A. D is the mother of B. How is C related to D?",
        "Daughter", ["Son", "Niece", "Cousin"], "C is A's sister and D is A's mother, so C is D's daughter.", topic="Blood Relations",
    )
    q2 = _blood_relations_item(
        "Mina is the daughter of Arun. Arun is the brother of Balu. How is Mina related to Balu?",
        "Niece", ["Daughter", "Sister", "Cousin"],
        "Mina is Arun's daughter and Arun is Balu's brother, so Mina is Balu's niece.", topic="Blood Relations",
    )
    q3 = _blood_relations_item(
        "Ravi is the son of Meena. Meena is the wife of Suresh. How is Ravi related to Suresh?",
        "Son", ["Brother", "Nephew", "Grandson"],
        "Meena is Ravi's mother and Suresh is her husband, so Ravi is Suresh's son.", topic="Blood Relations",
    )
    q4 = _blood_relations_item(
        "Asha is the sister of Ben. Ben is the father of Cara. How is Asha related to Cara?",
        "Aunt", ["Mother", "Sister", "Grandmother"],
        "Asha is Ben's sister and Ben is Cara's father, so Asha is Cara's aunt.", topic="Blood Relations",
    )
    q5 = _blood_relations_item(
        "Kiran is the father of Leela. Leela is the mother of Nikhil. How is Kiran related to Nikhil?",
        "Grandfather", ["Father", "Uncle", "Brother"],
        "Kiran is Leela's father and Leela is Nikhil's mother, so Kiran is Nikhil's grandfather.", topic="Blood Relations",
    )
    q6 = _blood_relations_item(
        "P is the brother of Q. Q is the mother of R. How is P related to R?",
        "Maternal uncle", ["Father", "Brother", "Grandfather"],
        "P is Q's brother and Q is R's mother, so P is R's maternal uncle.", topic="Blood Relations",
    )
    chunk1 = [q_dup, q2, q3]
    # Chunk 2 collides with chunk 1's q_dup on its first item.
    chunk2 = [q_dup, q5, q6]
    call_count = {"n": 0}

    def fake_json_completion(*args, **kwargs):
        call_budget = kwargs.get("call_budget")
        if call_budget is not None and not call_budget.try_consume():
            raise test_generation.AIProviderError(
                "provider_call_cap",
                f"Provider call cap reached ({call_budget.used}/{call_budget.limit})",
                False,
            )
        call_count["n"] += 1
        n = call_count["n"]
        if n == 1:
            payload = {"questions": chunk1}
        elif n == 2:
            payload = {"questions": chunk2}
        else:
            # Repair attempts keep returning the colliding question.
            payload = {"questions": [q_dup]}
        return payload, {"model": "test-model", "input_tokens": 100, "output_tokens": 50, "total_tokens": 150, "provider_calls": [{}]}

    monkeypatch.setattr(test_generation, "json_completion", fake_json_completion)
    return test_question_service, slots, q4, call_count


def _force_cross_chunk_collision(monkeypatch, service, slots):
    q_dup = _blood_relations_item(
        "A is the brother of B. C is the sister of A. D is the mother of B. How is C related to D?",
        "Daughter", ["Son", "Niece", "Cousin"],
        "C is A's sister and D is A's mother, so C is D's daughter.", topic="Blood Relations",
    )
    q2 = _blood_relations_item(
        "Mina is the daughter of Arun. Arun is the brother of Balu. How is Mina related to Balu?",
        "Niece", ["Daughter", "Sister", "Cousin"],
        "Mina is Arun's daughter and Arun is Balu's brother, so Mina is Balu's niece.", topic="Blood Relations",
    )
    q3 = _blood_relations_item(
        "Ravi is the son of Meena. Meena is the wife of Suresh. How is Ravi related to Suresh?",
        "Son", ["Brother", "Nephew", "Grandson"],
        "Meena is Ravi's mother and Suresh is her husband, so Ravi is Suresh's son.", topic="Blood Relations",
    )
    q5 = _blood_relations_item(
        "Kiran is the father of Leela. Leela is the mother of Nikhil. How is Kiran related to Nikhil?",
        "Grandfather", ["Father", "Uncle", "Brother"],
        "Kiran is Leela's father and Leela is Nikhil's mother, so Kiran is Nikhil's grandfather.", topic="Blood Relations",
    )
    q6 = _blood_relations_item(
        "P is the brother of Q. Q is the mother of R. How is P related to R?",
        "Maternal uncle", ["Father", "Brother", "Grandfather"],
        "P is Q's brother and Q is R's mother, so P is R's maternal uncle.", topic="Blood Relations",
    )
    batches = {
        "chunk-0001": [q_dup, q2, q3],
        "chunk-0002": [q_dup, q5, q6],
    }
    counts = {"calls": 0}

    def fake_generate(chunk_slots, **kwargs):
        budget = kwargs.get("call_budget")
        if budget is not None and not budget.try_consume():
            raise test_generation.AIProviderError(
                "provider_call_cap", f"Provider call cap reached ({budget.used}/{budget.limit})", False,
            )
        counts["calls"] += 1
        purpose = kwargs.get("generation_purpose")
        if purpose == "duplicate_repair":
            items = [q_dup]
            item_slots = chunk_slots
        else:
            items = batches[kwargs["chunk_id"]]
            item_slots = chunk_slots
        validated = [
            validate_generated_item(test_generation._canonicalize_batch_item(item, slot), slot)
            for item, slot in zip(items, item_slots)
        ]
        return validated, "test-model", service.empty_usage()

    monkeypatch.setattr(service, "generate_questions", fake_generate)
    return counts


def test_cross_chunk_collision_falls_back_to_filler(monkeypatch, caplog):
    import logging
    import time

    test_question_service, slots, q_filler, _ = _make_six_slot_collision_setup(monkeypatch)
    _force_cross_chunk_collision(monkeypatch, test_question_service, slots)
    canonical_filler = validate_generated_item(test_generation._canonicalize_batch_item(q_filler, slots[3]), slots[3])

    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=3, QUESTION_GENERATION_PARALLEL_CHUNKS=2,
        BATCH_GENERATION_MAX_ATTEMPTS=2, ALLOW_PARTIAL_TEST=True, PARTIAL_TEST_MAX_DROPPED=2,
        QUESTION_GENERATION_MAX_PROVIDER_CALLS=20, OPENAI_BATCH_TIMEOUT_SECONDS=30,
        DEV_CHUNK_GAP_SECONDS=0,
    )
    with caplog.at_level(logging.WARNING):
        with app.app_context():
            questions, _, _ = test_question_service.generate_question_set(
                slots, avoid_questions=[], deadline=time.monotonic() + 30,
                fill_missing=lambda missing_slots, keep_texts: [canonical_filler],
            )
    assert len(questions) == 6
    assert any("DUPLICATE_FALLBACK_FILLER" in rec.message for rec in caplog.records)


def test_cross_chunk_collision_falls_back_to_partial_test(monkeypatch, caplog):
    import logging
    import time

    test_question_service, slots, _, _ = _make_six_slot_collision_setup(monkeypatch)
    _force_cross_chunk_collision(monkeypatch, test_question_service, slots)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=3, QUESTION_GENERATION_PARALLEL_CHUNKS=2,
        BATCH_GENERATION_MAX_ATTEMPTS=2, ALLOW_PARTIAL_TEST=True, PARTIAL_TEST_MAX_DROPPED=2,
        QUESTION_GENERATION_MAX_PROVIDER_CALLS=20, OPENAI_BATCH_TIMEOUT_SECONDS=30,
        DEV_CHUNK_GAP_SECONDS=0,
    )
    with caplog.at_level(logging.WARNING):
        with app.app_context():
            questions, _, _ = test_question_service.generate_question_set(
                slots, avoid_questions=[], deadline=time.monotonic() + 30,
                fill_missing=lambda missing_slots, keep_texts: None,
            )
    assert len(questions) == 5
    assert any("PARTIAL_TEST_DROP" in rec.message for rec in caplog.records)


def test_provider_call_cap_stops_and_falls_back(monkeypatch, caplog):
    import logging
    import time

    test_question_service, slots, _, _ = _make_six_slot_collision_setup(monkeypatch)
    call_count = _force_cross_chunk_collision(monkeypatch, test_question_service, slots)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model", ALLOW_DEMO_QUESTIONS=False,
        QUESTION_GENERATION_CHUNK_SIZE=3, QUESTION_GENERATION_PARALLEL_CHUNKS=2,
        BATCH_GENERATION_MAX_ATTEMPTS=3, ALLOW_PARTIAL_TEST=True, PARTIAL_TEST_MAX_DROPPED=2,
        QUESTION_GENERATION_MAX_PROVIDER_CALLS=4, OPENAI_BATCH_TIMEOUT_SECONDS=30,
        DEV_CHUNK_GAP_SECONDS=0,
    )
    with caplog.at_level(logging.WARNING):
        with app.app_context():
            questions, _, _ = test_question_service.generate_question_set(
                slots, avoid_questions=[], deadline=time.monotonic() + 30,
                fill_missing=lambda missing_slots, keep_texts: None,
            )
    assert call_count["calls"] == 4
    assert len(questions) == 5
    assert any("PROVIDER_CALL_CAP_REACHED" in rec.message for rec in caplog.records)
