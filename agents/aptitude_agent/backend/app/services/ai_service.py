"""OpenAI-backed provider used by the Aptitude Agent.

This module intentionally keeps the provider-neutral completion contract that
the feature services already use while removing the agent's runtime Groq
dependency.  Retry, deadline, and circuit-breaker policy remains centralized
here so question, hint, and recommendation calls behave consistently.
"""
import json
import math
import random
import threading
import time
from typing import Any

from flask import current_app
from openai import OpenAI


_circuit_lock = threading.Lock()
# When every model answers 429, wait as long as OpenAI asks and try again this
# many more rounds (if the request deadline leaves room for a real call).
RATE_LIMIT_ROUNDS = 3
RATE_LIMIT_DEFAULT_WAIT_SECONDS = 2.0
RATE_LIMIT_MAX_WAIT_SECONDS = 30.0
# Time a call needs after a rate-limit wait for retrying to be worth it.
RATE_LIMIT_MIN_CALL_SECONDS = 5.0
_circuits = {}


class AIProviderError(RuntimeError):
    def __init__(self, kind, message, transient=False, status_code=None, retry_after=None):
        super().__init__(message)
        self.kind = kind
        self.transient = transient
        self.status_code = status_code
        self.retry_after = retry_after


def _provider_error(exc):
    name = type(exc).__name__.lower()
    status = getattr(exc, "status_code", None)
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", {}) or {}
    retry_after = headers.get("retry-after")
    if headers.get("retry-after-ms"):
        try:
            retry_after = float(headers.get("retry-after-ms")) / 1000
        except (TypeError, ValueError):
            pass
    if status == 400 and "json_validate_failed" in str(exc):
        return AIProviderError("invalid_json", str(exc), True, status, retry_after)
    if "auth" in name or status in (401, 403):
        return AIProviderError("authentication", str(exc), False, status, retry_after)
    if status == 404:
        return AIProviderError("model_not_found", str(exc), False, status, retry_after)
    if status == 400:
        return AIProviderError("invalid_request", str(exc), False, status, retry_after)
    if "rate" in name or status == 429:
        return AIProviderError("rate_limit", str(exc), True, status, retry_after)
    if "timeout" in name or "connect" in name or status == 408 or (isinstance(status, int) and status >= 500):
        return AIProviderError("transient", str(exc), True, status, retry_after)
    return AIProviderError("request", str(exc), False, status, retry_after)


def provider_error_code(exc):
    """Map an AIProviderError to a specific internal reliability error code."""
    kind = getattr(exc, "kind", "")
    if kind == "provider_call_cap":
        return "PROVIDER_CALL_CAP_REACHED"
    if kind == "rate_limit":
        return "RATE_LIMITED"
    if kind == "invalid_json":
        return "BAD_JSON"
    if kind == "deadline_exceeded" or getattr(exc, "status_code", None) == 408 or "timeout" in str(exc).lower():
        return "LLM_TIMEOUT"
    return "PROVIDER_ERROR"


def empty_usage():
    return {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0, "cached_input_tokens": 0, "model": None, "generation_calls": []}


def merge_usage(first, second):
    merged = {key: int(first.get(key, 0) or 0) + int(second.get(key, 0) or 0)
              for key in ("input_tokens", "output_tokens", "total_tokens", "cached_input_tokens")}
    merged["model"] = second.get("model") or first.get("model")
    for key in ("provider_wait_ms", "provider_retry_count", "provider_attempt_count", "template_duplicate_retry_count"):
        merged[key] = (float(first.get(key, 0) or 0) + float(second.get(key, 0) or 0))
    merged["provider_retry_count"] = int(merged["provider_retry_count"])
    merged["provider_attempt_count"] = int(merged["provider_attempt_count"])
    merged["template_duplicate_retry_count"] = int(merged["template_duplicate_retry_count"])
    merged["finish_reason"] = second.get("finish_reason") or first.get("finish_reason")
    merged["response_truncated"] = bool(first.get("response_truncated") or second.get("response_truncated"))
    merged["generation_calls"] = list(first.get("generation_calls", [])) + list(second.get("generation_calls", []))
    return merged


def response_usage(response, model):
    usage = getattr(response, "usage", None)
    input_tokens = int(getattr(usage, "prompt_tokens", 0) or 0)
    output_tokens = int(getattr(usage, "completion_tokens", 0) or 0)
    details = getattr(usage, "prompt_tokens_details", None) or getattr(usage, "input_tokens_details", None)
    cached_input_tokens = int(getattr(details, "cached_tokens", 0) or 0)
    choices = getattr(response, "choices", None) or []
    finish_reason = str(getattr(choices[0], "finish_reason", "") or "") if choices else ""
    return {"input_tokens": input_tokens, "output_tokens": output_tokens,
            "total_tokens": int(getattr(usage, "total_tokens", 0) or input_tokens + output_tokens),
            "cached_input_tokens": cached_input_tokens,
            "usage_available": usage is not None,
            "model": getattr(response, "model", None) or model, "finish_reason": finish_reason,
            "response_truncated": finish_reason == "length"}


def client(timeout=None):
    key = current_app.config.get("OPENAI_API_KEY")
    if not key:
        return None
    base_url = current_app.config.get("OPENAI_BASE_URL") or None
    return OpenAI(
        api_key=key,
        base_url=base_url,
        timeout=timeout or current_app.config["OPENAI_TIMEOUT_SECONDS"],
        max_retries=0,
    )


def _models():
    ordered = [current_app.config.get("OPENAI_MODEL"), *current_app.config.get("OPENAI_FALLBACK_MODELS", ())]
    return list(dict.fromkeys(model for model in ordered if model))


def _available(model):
    with _circuit_lock:
        return _circuits.get(model, {}).get("open_until", 0) <= time.monotonic()


def _success(model):
    with _circuit_lock:
        _circuits[model] = {"failures": 0, "open_until": 0, "rate_limit_hits": 0}


def _failure(model, error):
    with _circuit_lock:
        state = _circuits.setdefault(model, {"failures": 0, "open_until": 0})
        state["failures"] += 1
        if state["failures"] >= current_app.config["OPENAI_CIRCUIT_FAILURE_THRESHOLD"]:
            state["open_until"] = time.monotonic() + current_app.config["OPENAI_CIRCUIT_COOLDOWN_SECONDS"]


def _rate_limited(model, error):
    # A 429 says "slow down for a moment", not "OpenAI is down": without a
    # Retry-After header use exponential backoff with jitter instead of blocking
    # the model for the whole 60-90 s outage cooldown.
    with _circuit_lock:
        state = _circuits.setdefault(model, {"failures": 0, "open_until": 0, "rate_limit_hits": 0})
        hits = int(state.get("rate_limit_hits", 0) or 0)
        try:
            retry_after = max(0.1, float(error.retry_after))
        except (TypeError, ValueError):
            retry_after = RATE_LIMIT_DEFAULT_WAIT_SECONDS * (2 ** min(hits, 4))
        retry_after = min(retry_after, RATE_LIMIT_MAX_WAIT_SECONDS)
        state["rate_limit_hits"] = hits + 1
        state["open_until"] = max(state.get("open_until", 0), time.monotonic() + retry_after + 0.15)


def _remaining_seconds(deadline):
    return None if deadline is None else deadline - time.monotonic()


def _complete(request_builder, *, models=None, deadline=None, timeout=None, call_budget=None):
    if not current_app.config.get("OPENAI_API_KEY"):
        raise AIProviderError("authentication", "OPENAI_API_KEY is not configured", False)
    selected_models = list(dict.fromkeys(models or _models()))
    last_error = None
    wait_ms = 0.0
    retries = 0
    attempts = 0
    provider_calls = []
    for rate_limit_round in range(RATE_LIMIT_ROUNDS + 1):
        if call_budget is not None and call_budget.exhausted():
            last_error = AIProviderError(
                "provider_call_cap",
                f"Provider call cap reached ({call_budget.used}/{call_budget.limit})",
                False,
            )
            last_error.error_code = "PROVIDER_CALL_CAP_REACHED"
            break
        if rate_limit_round:
            if not _wait_for_a_model(selected_models, deadline, after_rate_limit=True):
                break
            retries += 1
            current_app.logger.info("OpenAI rate limited on every model; retrying round=%s/%s", rate_limit_round, RATE_LIMIT_ROUNDS)
        else:
            _wait_for_a_model(selected_models, deadline)
        result, last_error, wait_ms, retries, attempts = _try_models(
            request_builder, selected_models, deadline, timeout, last_error, wait_ms, retries, attempts, provider_calls,
            call_budget=call_budget,
        )
        if result is not None:
            return result
        if not last_error or last_error.kind != "rate_limit":
            break
    if last_error:
        last_error.provider = "openai"
        last_error.model = getattr(last_error, "model", None)
        last_error.error_code = provider_error_code(last_error)
        last_error.provider_attempt_count = attempts
        last_error.provider_retry_count = retries
        last_error.provider_wait_ms = round(wait_ms, 2)
        last_error.provider_calls = provider_calls
        raise last_error
    raise AIProviderError("circuit_open", f"OpenAI circuit is open for configured models: {', '.join(selected_models)}", True)


def _wait_for_a_model(selected_models, deadline, after_rate_limit=False):
    """Sleep until the soonest model may be called again, when the deadline
    allows; return False when it does not (or nothing is blocked)."""
    if not selected_models:
        return False
    with _circuit_lock:
        wait = min(max(0.0, _circuits.get(model, {}).get("open_until", 0) - time.monotonic()) for model in selected_models)
    if wait <= 0:
        return True
    remaining = _remaining_seconds(deadline)
    needed = wait + (RATE_LIMIT_MIN_CALL_SECONDS if after_rate_limit else 0)
    if remaining is not None and needed >= remaining:
        return False
    if remaining is None and wait > RATE_LIMIT_MAX_WAIT_SECONDS:
        return False
    # Jitter so the threads that were all told to wait do not retry together.
    time.sleep(wait + (random.uniform(0, min(1.0, wait / 2)) if after_rate_limit else 0))
    return True


def _try_models(request_builder, selected_models, deadline, timeout, last_error, wait_ms, retries, attempts, provider_calls, *, call_budget=None):
    """One pass over the configured models. Returns (result or None, ...counters)."""
    for model in selected_models:
        if not _available(model):
            continue
        for model_attempt in range(3):
            if call_budget is not None and not call_budget.try_consume():
                last_error = AIProviderError(
                    "provider_call_cap",
                    f"Provider call cap reached ({call_budget.used}/{call_budget.limit})",
                    False,
                )
                last_error.error_code = "PROVIDER_CALL_CAP_REACHED"
                current_app.logger.warning(
                    "Provider call cap reached internal_code=PROVIDER_CALL_CAP_REACHED used=%s cap=%s",
                    call_budget.used, call_budget.limit,
                )
                return None, last_error, wait_ms, retries, attempts
            remaining = _remaining_seconds(deadline)
            if remaining is not None and remaining <= 0:
                raise AIProviderError("deadline_exceeded", "OpenAI request deadline exceeded", True)
            call_timeout = float(timeout or current_app.config["OPENAI_TIMEOUT_SECONDS"])
            if remaining is not None:
                call_timeout = min(call_timeout, remaining)
            call_timeout = max(0.1, call_timeout)
            started = time.perf_counter()
            attempts += 1
            try:
                response = request_builder(client(call_timeout), model)
                elapsed = (time.perf_counter() - started) * 1000
                wait_ms += elapsed
                _success(model)
                token_usage = response_usage(response, model)
                provider_calls.append({
                    "provider": "openai", "model": token_usage["model"],
                    "input_tokens": token_usage["input_tokens"], "output_tokens": token_usage["output_tokens"],
                    "total_tokens": token_usage["total_tokens"], "cached_input_tokens": token_usage["cached_input_tokens"],
                    "usage_available": token_usage["usage_available"], "status": "success",
                    "provider_attempt_number": attempts,
                })
                current_app.logger.info("OpenAI provider timing model=%s attempt=%s status=success duration_ms=%.2f retry_count=%s", model, model_attempt + 1, elapsed, retries)
                info = {"provider_wait_ms": round(wait_ms, 2), "provider_retry_count": retries,
                        "provider_attempt_count": attempts, "provider_calls": list(provider_calls)}
                return (response, model, info), last_error, wait_ms, retries, attempts
            except Exception as exc:
                elapsed = (time.perf_counter() - started) * 1000
                wait_ms += elapsed
                last_error = _provider_error(exc)
                last_error.provider = "openai"
                last_error.model = model
                last_error.error_code = provider_error_code(last_error)
                provider_calls.append({
                    "provider": "openai", "model": model, "input_tokens": 0,
                    "output_tokens": 0, "total_tokens": 0, "cached_input_tokens": 0,
                    "usage_available": False, "status": "failed",
                    "provider_attempt_number": attempts,
                })
                empty_failed_gen = last_error.kind == "invalid_json" and (
                    "failed_generation': ''" in str(exc) or '"failed_generation": ""' in str(exc)
                )
                current_app.logger.warning(
                    "OpenAI provider timing model=%s attempt=%s status=failed duration_ms=%.2f internal_code=%s kind=%s http_status=%s retry_after=%s empty_failed_generation=%s error_type=%s error=%s",
                    model, model_attempt + 1, elapsed, last_error.error_code, last_error.kind, last_error.status_code, last_error.retry_after, empty_failed_gen, type(exc).__name__, str(exc)[:500],
                )
                if last_error.kind == "rate_limit":
                    _rate_limited(model, last_error)
                    break
                if last_error.transient and last_error.kind != "invalid_json":
                    _failure(model, last_error)
                max_attempts_for_kind = 3 if last_error.kind == "invalid_json" else 2
                if not last_error.transient or model_attempt + 1 >= max_attempts_for_kind:
                    break
                retries += 1
    return None, last_error, wait_ms, retries, attempts


def json_completion(system: str, prompt: str, temperature: float = 0, *, models=None, deadline=None, timeout=None, maximum_tokens=None, response_schema=None, schema_name="aptitude_response", call_budget=None):
    def request(openai_client, model):
        response_format = (
            {"type": "json_schema", "json_schema": {"name": schema_name, "strict": True, "schema": response_schema}}
            if response_schema else {"type": "json_object"}
        )
        return openai_client.chat.completions.create(
            model=model,
            temperature=temperature,
            response_format=response_format,
            max_tokens=maximum_tokens or current_app.config["OPENAI_JSON_MAX_COMPLETION_TOKENS"],
            messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}],
        )
    response, model, meta = _complete(request, models=models, deadline=deadline, timeout=timeout, call_budget=call_budget)
    usage = {**response_usage(response, model), **meta}
    content = response.choices[0].message.content
    if not content:
        error = AIProviderError("empty_response", "OpenAI returned an empty JSON response", True)
        error.provider_usage = usage
        raise error
    content = content.strip()
    if content.startswith("```"):
        content = content.split("\n", 1)[1] if "\n" in content else content
        content = content.rsplit("```", 1)[0].strip()
    try:
        parsed = json.loads(content)
    except (TypeError, ValueError) as exc:
        exc.provider_usage = usage
        if usage.get("response_truncated") or usage.get("finish_reason") == "length":
            exc.error_code = "OUTPUT_TOO_LONG"
        raise
    if not isinstance(parsed, dict):
        raise ValueError("OpenAI response must be a JSON object")
    return parsed, usage


def text_completion(system: str, prompt: str, maximum_tokens: int = 180, *, models=None, deadline=None, timeout=None, reasoning_effort=None):
    def request(openai_client, model):
        return openai_client.chat.completions.create(
            model=model,
            temperature=0.3,
            max_tokens=maximum_tokens,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}],
        )
    response, model, meta = _complete(request, models=models, deadline=deadline, timeout=timeout)
    content = response.choices[0].message.content
    usage = {**response_usage(response, model), **meta}
    if not content:
        raise AIProviderError("empty_response", f"OpenAI returned empty text content model={model}", True)
    return content, usage
