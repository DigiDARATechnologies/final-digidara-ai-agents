import importlib
import sys

from flask import Flask

from backend.app.services import ai_service


def _reload_config(monkeypatch, env_vars):
    for key in ("APP_ENV", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL", "OPENAI_FALLBACK_MODELS", "GROQ_API_KEY", "GROQ_BASE_URL", "GROQ_MODEL"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env_vars.items():
        monkeypatch.setenv(key, value)
    if "backend.app.config" in sys.modules:
        mod = importlib.reload(sys.modules["backend.app.config"])
    else:
        mod = importlib.import_module("backend.app.config")
    return mod.Config


def test_development_uses_groq_when_groq_api_key_is_set(monkeypatch):
    cfg = _reload_config(monkeypatch, {
        "APP_ENV": "development",
        "OPENAI_API_KEY": "sk-openai-real",
        "GROQ_API_KEY": "gsk-test-key",
        "GROQ_MODEL": "openai/gpt-oss-120b",
    })
    assert cfg.OPENAI_API_KEY == "gsk-test-key"
    assert cfg.OPENAI_BASE_URL == "https://api.groq.com/openai/v1"
    assert cfg.OPENAI_MODEL == "openai/gpt-oss-120b"
    assert cfg.OPENAI_FALLBACK_MODELS == ()
    assert cfg.QUESTION_GENERATION_PARALLEL_CHUNKS == 1
    assert cfg.QUESTION_GENERATION_CHUNK_SIZE >= 5


def test_production_ignores_groq_and_keeps_openai(monkeypatch):
    cfg = _reload_config(monkeypatch, {
        "APP_ENV": "production",
        "OPENAI_API_KEY": "sk-openai-prod",
        "GROQ_API_KEY": "gsk-should-be-ignored",
    })
    assert cfg.OPENAI_API_KEY == "sk-openai-prod"
    assert cfg.OPENAI_BASE_URL == ""
    assert cfg.OPENAI_MODEL == "gpt-4o-mini"
    assert cfg.OPENAI_FALLBACK_MODELS == ("gpt-4.1-mini",)
    assert cfg.QUESTION_GENERATION_CHUNK_SIZE == 5
    assert cfg.QUESTION_GENERATION_PARALLEL_CHUNKS == 8


def test_ai_service_client_passes_base_url(monkeypatch):
    captured = {}

    def fake_openai(**kwargs):
        captured.update(kwargs)
        return "client"

    monkeypatch.setattr(ai_service, "OpenAI", fake_openai)
    app = Flask(__name__)
    app.config.update(
        OPENAI_API_KEY="gsk-test",
        OPENAI_BASE_URL="https://api.groq.com/openai/v1",
        OPENAI_TIMEOUT_SECONDS=12,
    )
    with app.app_context():
        result = ai_service.client()

    assert result == "client"
    assert captured["api_key"] == "gsk-test"
    assert captured["base_url"] == "https://api.groq.com/openai/v1"
