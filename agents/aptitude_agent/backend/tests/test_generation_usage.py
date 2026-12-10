from types import SimpleNamespace
import hashlib
import pytest

from flask import Flask

from backend.app.services.ai_service import merge_usage, response_usage
from backend.app.services import ai_service
from backend.app.services.usage_service import estimate_usage_cost
from backend.app.services import usage_service
from backend.app.services import test_generation
from backend.app.services import test_question_service


def pricing_app():
    app = Flask(__name__)
    app.config.update(
        OPENAI_MODEL="primary-model",
        OPENAI_INPUT_COST_PER_MILLION=0.15,
        OPENAI_OUTPUT_COST_PER_MILLION=0.60,
        OPENAI_MODEL_PRICING={
            "fallback-model": {
                "input_per_million": 1.0,
                "output_per_million": 3.0,
                "cached_input_per_million": 0.25,
            },
        },
    )
    return app


def test_primary_and_fallback_costs_use_their_configured_model_rates():
    app = pricing_app()
    usage = {"input_tokens": 1000, "output_tokens": 100, "cached_input_tokens": 0}
    with app.app_context():
        primary, primary_status = estimate_usage_cost("primary-model", usage)
        fallback, fallback_status = estimate_usage_cost("fallback-model-2026-11-01", usage)
    assert primary_status == fallback_status == "priced"
    assert float(primary) == 0.00021
    assert float(fallback) == 0.0013


def test_cached_input_tokens_are_priced_separately():
    app = pricing_app()
    with app.app_context():
        cost, status = estimate_usage_cost("fallback-model", {
            "input_tokens": 1000, "cached_input_tokens": 200, "output_tokens": 100,
        })
    assert status == "priced"
    assert float(cost) == 0.00115


def test_unknown_model_missing_usage_and_unpriced_cached_usage_are_unknown():
    app = pricing_app()
    with app.app_context():
        unknown, unknown_status = estimate_usage_cost("unconfigured", {"input_tokens": 1, "output_tokens": 1})
        missing, missing_status = estimate_usage_cost("primary-model", {"usage_available": False})
        cached, cached_status = estimate_usage_cost("primary-model", {
            "input_tokens": 100, "cached_input_tokens": 10, "output_tokens": 2,
        })
    assert unknown is None and unknown_status == "unknown_model_pricing"
    assert missing is None and missing_status == "missing_usage"
    assert cached is None and cached_status == "cached_pricing_unavailable"


def test_response_usage_uses_returned_model_and_captures_cached_tokens():
    response = SimpleNamespace(
        model="fallback-model-2026-11-01",
        usage=SimpleNamespace(
            prompt_tokens=100, completion_tokens=25, total_tokens=125,
            prompt_tokens_details=SimpleNamespace(cached_tokens=40),
        ),
        choices=[SimpleNamespace(finish_reason="stop")],
    )
    usage = response_usage(response, "configured-name")
    assert usage["model"] == "fallback-model-2026-11-01"
    assert usage["input_tokens"] == 100
    assert usage["output_tokens"] == 25
    assert usage["cached_input_tokens"] == 40
    assert usage["usage_available"] is True


def test_provider_fallback_records_each_http_attempt_and_actual_response_model(monkeypatch):
    response = SimpleNamespace(
        model="fallback-model-2026-11-01",
        usage=SimpleNamespace(
            prompt_tokens=20, completion_tokens=5, total_tokens=25,
            prompt_tokens_details=SimpleNamespace(cached_tokens=4),
        ),
        choices=[SimpleNamespace(finish_reason="stop")],
    )

    def request_builder(_client, model):
        if model == "primary-model":
            raise RuntimeError("mock primary failure")
        return response

    monkeypatch.setattr(ai_service, "client", lambda _timeout: object())
    monkeypatch.setattr(ai_service, "_available", lambda _model: True)
    monkeypatch.setattr(ai_service, "_success", lambda _model: None)
    with pricing_app().app_context():
        result, error, _wait, retries, attempts = ai_service._try_models(
            request_builder, ["primary-model", "fallback-model"], None, 1,
            None, 0, 0, 0, [],
        )
    assert result is not None and error.kind == "request" and retries == 0 and attempts == 2
    assert result[1] == "fallback-model"
    provider_calls = result[2]["provider_calls"]
    assert [(call["model"], call["status"]) for call in provider_calls] == [
        ("primary-model", "failed"), ("fallback-model-2026-11-01", "success"),
    ]
    assert provider_calls[1]["cached_input_tokens"] == 4


def test_usage_merge_sums_tokens_and_preserves_call_records_for_chunks_and_repairs():
    first_call = {"chunk_id": "chunk-0001", "generation_purpose": "initial"}
    repair_call = {"chunk_id": "chunk-0002", "generation_purpose": "duplicate_repair"}
    merged = merge_usage(
        {"input_tokens": 10, "output_tokens": 2, "total_tokens": 12, "cached_input_tokens": 1,
         "generation_calls": [first_call]},
        {"input_tokens": 5, "output_tokens": 3, "total_tokens": 8, "cached_input_tokens": 2,
         "generation_calls": [repair_call]},
    )
    assert (merged["input_tokens"], merged["output_tokens"], merged["total_tokens"]) == (15, 5, 20)
    assert merged["cached_input_tokens"] == 3
    assert merged["generation_calls"] == [first_call, repair_call]


def test_failed_generation_records_model_attempts_without_fabricating_usage(monkeypatch):
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="mock-key", OPENAI_MODEL="primary-model",
        OPENAI_MODEL_PRICING={}, ALLOW_DEMO_QUESTIONS=False,
    )

    def fail(*_args, **_kwargs):
        error = test_generation.ProviderError("transient", "mock provider failure", True, 503)
        error.provider = "openai"
        error.model = "fallback-model"
        error.provider_attempt_count = 2
        error.provider_retry_count = 1
        error.provider_calls = [
            {"provider": "openai", "model": "primary-model", "input_tokens": 0,
             "output_tokens": 0, "total_tokens": 0, "cached_input_tokens": 0,
             "usage_available": False, "status": "failed", "provider_attempt_number": 1},
            {"provider": "openai", "model": "fallback-model", "input_tokens": 0,
             "output_tokens": 0, "total_tokens": 0, "cached_input_tokens": 0,
             "usage_available": False, "status": "failed", "provider_attempt_number": 2},
        ]
        raise error

    monkeypatch.setattr(test_generation, "json_completion", fail)
    slot = {"category": "Quantitative Aptitude", "topic": "Average", "difficulty": "Medium"}
    with app.app_context(), pytest.raises(test_generation.ProviderError) as caught:
        test_generation.generate_questions(
            [slot], max_validation_attempts=1, test_id="test-1", chunk_id="chunk-0002",
            generation_purpose="chunk_retry",
        )
    assert len(caught.value.generation_calls) == 2
    call = caught.value.generation_calls[-1]
    assert call["status"] == "failed"
    assert call["model"] == "fallback-model"
    assert call["provider_attempt_count"] == 1
    assert call["provider_attempt_number"] == 2
    assert call["provider_retry_count"] == 1
    assert call["total_tokens"] == 0 and call["cost_usd"] is None
    assert call["cost_status"] == "missing_usage"
    assert call["generation_purpose"] == "chunk_retry"


def _chunk_test_app():
    app = Flask(__name__)
    app.config.update(
        QUESTION_GENERATION_CHUNK_SIZE=3, QUESTION_GENERATION_PARALLEL_CHUNKS=2,
        ALLOW_DEMO_QUESTIONS=False, BATCH_GENERATION_MAX_ATTEMPTS=2,
        OPENAI_BATCH_TIMEOUT_SECONDS=10,
    )
    return app


def _slot(index):
    return {"category": "Quantitative Aptitude", "topic": f"Topic {index}", "difficulty": "Easy"}


def _call(call_id, purpose):
    return {
        "chunk_id": call_id, "generation_purpose": purpose,
        "provider": "openai", "model": "mock-model", "input_tokens": 3,
        "output_tokens": 2, "total_tokens": 5, "cached_input_tokens": 0,
        "provider_attempt_count": 1, "provider_retry_count": 0,
        "status": "success", "cost_usd": 0.00001, "cost_status": "priced",
    }


def test_chunk_retry_usage_is_aggregated_and_purpose_tagged(monkeypatch):
    calls = []
    attempts = {}

    def fake_generate(slots, *, chunk_id, generation_purpose, **_kwargs):
        topics = [slot["topic"] for slot in slots]
        calls.append((chunk_id, generation_purpose, topics))
        attempts[tuple(topics)] = attempts.get(tuple(topics), 0) + 1
        if topics[0] == "Topic 0" and attempts[tuple(topics)] == 1:
            error = ValueError("mock invalid chunk")
            error.generation_calls = [_call(chunk_id, "initial")]
            raise error
        questions = [{"question": " ".join(hashlib.sha256(topic.encode()).hexdigest()[i:i+8] for i in range(0, 64, 8)), "content_hash": f"hash:{topic}",
                      "topic": topic, "category": "Quantitative Aptitude", "difficulty": "Easy"}
                     for topic in topics]
        usage = {"input_tokens": 3, "output_tokens": 2, "total_tokens": 5,
                 "generation_calls": [_call(chunk_id, generation_purpose)]}
        return questions, "mock-model", usage

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    with _chunk_test_app().app_context():
        _, _, usage = test_question_service.generate_question_set(
            [_slot(i) for i in range(6)], avoid_questions=[], deadline=10**20, test_id="test-1",
        )
    assert [row[1] for row in calls] == ["initial", "initial", "chunk_retry"] or sorted(row[1] for row in calls) == ["chunk_retry", "initial", "initial"]
    assert {call["generation_purpose"] for call in usage["generation_calls"]} == {"initial", "chunk_retry"}
    assert len(usage["generation_calls"]) == 3  # failed initial + retry + other initial chunk
    assert sum(call["total_tokens"] for call in usage["generation_calls"]) == 15
    assert (usage["input_tokens"], usage["output_tokens"], usage["total_tokens"]) == (9, 6, 15)


def test_duplicate_repair_usage_is_recorded_as_a_separate_call(monkeypatch):
    def fake_generate(slots, *, chunk_id, generation_purpose, **_kwargs):
        questions = []
        for slot in slots:
            question = "Repeated question" if slot["topic"] in {"Topic 0", "Topic 3"} and generation_purpose == "initial" else " ".join(hashlib.sha256(f"{slot['topic']} {generation_purpose}".encode()).hexdigest()[i:i+8] for i in range(0, 64, 8))
            questions.append({"question": question, "content_hash": f"hash:{question}",
                              "topic": slot["topic"], "category": slot["category"], "difficulty": slot["difficulty"]})
        usage = {"input_tokens": 3, "output_tokens": 2, "total_tokens": 5,
                 "generation_calls": [_call(chunk_id, generation_purpose)]}
        return questions, "mock-model", usage

    monkeypatch.setattr(test_question_service, "generate_questions", fake_generate)
    with _chunk_test_app().app_context():
        _, _, usage = test_question_service.generate_question_set(
            [_slot(i) for i in range(6)], avoid_questions=[], deadline=10**20,
        )
    repair_calls = [call for call in usage["generation_calls"] if call["generation_purpose"] == "duplicate_repair"]
    assert len(repair_calls) == 1
    assert repair_calls[0]["chunk_id"] == "chunk-0002"


def test_aggregate_usage_event_keeps_legacy_question_batch_operation(monkeypatch):
    captured = []
    monkeypatch.setattr(usage_service.db.session, "add", captured.append)
    app = pricing_app()
    with app.app_context(), app.test_request_context("/api/aptitude/tests"):
        event = usage_service.record_usage(
            "learner-1", "question_batch_generation", "primary-model",
            {"model": "primary-model", "input_tokens": 1000, "output_tokens": 100,
             "total_tokens": 1100, "estimated_cost_usd": 0.00021},
            test_id="test-1",
        )
    assert event is captured[0]
    assert event.operation == "question_batch_generation"
    assert event.model == "primary-model"
    assert (event.input_tokens, event.output_tokens, event.total_tokens) == (1000, 100, 1100)
    assert float(event.estimated_cost_usd) == 0.00021
