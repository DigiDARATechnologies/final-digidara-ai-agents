import os
import json
from dotenv import load_dotenv

load_dotenv()


def flag(name, default=False):
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


class Config:
    APP_ENV = os.getenv("APP_ENV", "development").lower()
    DEBUG = flag("DEBUG", APP_ENV == "development")
    TESTING = False
    SECRET_KEY = os.getenv("SECRET_KEY", "development-only-change-me")
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True, "pool_recycle": 280,
        # Per gunicorn worker, sized for its 32 request threads: a test being
        # generated keeps its connection while it waits for OpenAI.
        "pool_size": int(os.getenv("DB_POOL_SIZE") or "32"),
        "max_overflow": int(os.getenv("DB_MAX_OVERFLOW") or "16"),
        "pool_timeout": 30,
    }
    FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    APP_TIMEZONE_OFFSET_MINUTES = int(os.getenv("APP_TIMEZONE_OFFSET_MINUTES", "330"))
    JWT_SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me")
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_AUDIENCE = os.getenv("JWT_AUDIENCE", "aptitude-ai")
    JWT_ISSUER = os.getenv("JWT_ISSUER", "aptidara")
    AUTH_TOKEN_TTL_SECONDS = int(os.getenv("AUTH_TOKEN_TTL_SECONDS", "43200"))
    SINGLE_USER_MODE = flag("SINGLE_USER_MODE", True)
    LOCAL_USER_ID = os.getenv("LOCAL_USER_ID", "demo-student-001").strip()
    LOCAL_USER_EMAIL = os.getenv("LOCAL_USER_EMAIL", "kiruthika@example.edu").strip().lower()
    LOCAL_USER_NAME = os.getenv("LOCAL_USER_NAME", "Kiruthika").strip()
    ALLOW_DEMO_QUESTIONS = flag("ALLOW_DEMO_QUESTIONS", True)
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "").strip()
    OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
    # OpenAI rate limits are per model, so a fallback model is also extra
    # capacity when hundreds of learners start a test at once. It is used only
    # while the primary model is rate-limited or failing. "none" disables it.
    OPENAI_FALLBACK_MODELS = tuple(
        model.strip() for model in (os.getenv("OPENAI_FALLBACK_MODELS") or "gpt-4.1-mini").split(",")
        if model.strip() and model.strip().lower() != "none"
    )
    # Local testing can opt into Groq via GROQ_API_KEY in gitignored .env;
    # production always uses the OpenAI configuration above.
    GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
    GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").strip()
    GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
    GROQ_FALLBACK_MODELS = tuple(
        model.strip() for model in (os.getenv("GROQ_FALLBACK_MODELS") or "none").split(",")
        if model.strip() and model.strip().lower() != "none"
    )
    # Learner-facing OpenAI calls are strictly bounded.
    OPENAI_TIMEOUT_SECONDS = float(os.getenv("OPENAI_TIMEOUT_SECONDS", "12"))
    OPENAI_BACKGROUND_TIMEOUT_SECONDS = float(os.getenv("OPENAI_BACKGROUND_TIMEOUT_SECONDS", "20"))
    BATCH_GENERATION_DEADLINE_SECONDS = max(30.0, float(os.getenv("BATCH_GENERATION_DEADLINE_SECONDS", "180")))
    OPENAI_BATCH_TIMEOUT_SECONDS = max(15.0, float(os.getenv("OPENAI_BATCH_TIMEOUT_SECONDS", "120")))
    # A batch discards and fully regenerates ALL of its questions if even one
    # fails content validation (see test_generation.py), so one bad draw for
    # one topic burns a whole attempt. 2 left production with no headroom:
    # a mixed test that draws an unlucky topic twice in a row (each attempt
    # took ~15s here, well under the 180s deadline) hits "exhausted" and
    # 503s with ALLOW_DEMO_QUESTIONS off, instead of getting the one more
    # independently-varied retry that would likely have succeeded.
    BATCH_GENERATION_MAX_ATTEMPTS = max(1, min(3, int(os.getenv("BATCH_GENERATION_MAX_ATTEMPTS", "3"))))
    SLOT_FALLBACK_MAX_FAILURES = max(1, min(5, int(os.getenv("SLOT_FALLBACK_MAX_FAILURES", "3"))))
    ALLOW_PARTIAL_TEST = os.getenv("ALLOW_PARTIAL_TEST", "true").strip().lower() in ("1", "true", "yes", "on")
    PARTIAL_TEST_MAX_DROPPED = max(0, min(3, int(os.getenv("PARTIAL_TEST_MAX_DROPPED", "2"))))
    # A large Mixed Test (up to 60 questions) used to be ONE provider request:
    # ~15,000 output tokens against a 120 s timeout and a 16,000-token cap, so
    # big tests timed out or came back truncated and the learner got a 503.
    # Tests larger than this many questions are generated as chunks of this
    # size, in parallel, each with its own validation retries.
    # Three questions per request: a slot the model gets wrong costs a retry
    # of three questions, not of ten, and a 21-question test runs as seven
    # small requests side by side.
    QUESTION_GENERATION_CHUNK_SIZE = max(3, min(30, int(os.getenv("QUESTION_GENERATION_CHUNK_SIZE", "5"))))
    QUESTION_GENERATION_PARALLEL_CHUNKS = max(1, min(12, int(os.getenv("QUESTION_GENERATION_PARALLEL_CHUNKS", "8"))))
    # This is a hard per-test safety limit on actual provider attempts, not
    # question-generation batches. Keep the configurable ceiling below 40.
    QUESTION_GENERATION_MAX_PROVIDER_CALLS = max(1, min(39, int(os.getenv("QUESTION_GENERATION_MAX_PROVIDER_CALLS", "20"))))
    DEV_CHUNK_GAP_SECONDS = max(0.0, float(os.getenv("DEV_CHUNK_GAP_SECONDS", "0")))
    if APP_ENV != "production" and GROQ_API_KEY:
        OPENAI_API_KEY = GROQ_API_KEY
        OPENAI_BASE_URL = GROQ_BASE_URL
        OPENAI_MODEL = GROQ_MODEL
        OPENAI_FALLBACK_MODELS = tuple(filter(GROQ_MODEL.__ne__, GROQ_FALLBACK_MODELS))
        # Groq free-tier TPM limits (8k-30k/min) are hit immediately by 4 parallel
        # chunks; run 5-question chunks sequentially in dev Groq mode only.
        QUESTION_GENERATION_CHUNK_SIZE = max(5, QUESTION_GENERATION_CHUNK_SIZE)
        QUESTION_GENERATION_PARALLEL_CHUNKS = 1
        DEV_CHUNK_GAP_SECONDS = max(0.0, float(os.getenv("DEV_CHUNK_GAP_SECONDS", "20")))
    HINT_TIMEOUT_SECONDS = float(os.getenv("HINT_TIMEOUT_SECONDS", "5"))
    RECOMMENDATION_TIMEOUT_SECONDS = max(1.0, min(8.0, float(os.getenv("RECOMMENDATION_TIMEOUT_SECONDS", "7"))))
    HINT_MAX_COMPLETION_TOKENS = max(64, min(128, int(os.getenv("HINT_MAX_COMPLETION_TOKENS", "96"))))
    # OpenAI reasoning models default to 1,024 completion tokens. That can
    # truncate the hidden reasoning plus the JSON document before the closing
    # brace, producing json_validate_failed even for a single question.
    OPENAI_JSON_MAX_COMPLETION_TOKENS = max(1024, int(os.getenv("OPENAI_JSON_MAX_COMPLETION_TOKENS", "2048")))
    # A complete mixed test can contain up to sixty questions.
    QUESTION_GENERATION_TOKENS_PER_SLOT = max(400, min(4000, int(os.getenv("QUESTION_GENERATION_TOKENS_PER_SLOT", "1500"))))
    QUESTION_GENERATION_MIN_COMPLETION_TOKENS = max(512, min(4096, int(os.getenv("QUESTION_GENERATION_MIN_COMPLETION_TOKENS", "1500"))))
    QUESTION_GENERATION_MAX_COMPLETION_TOKENS = max(4096, min(24000, int(os.getenv("QUESTION_GENERATION_MAX_COMPLETION_TOKENS", "16000"))))
    OPENAI_CIRCUIT_FAILURE_THRESHOLD = max(1, int(os.getenv("OPENAI_CIRCUIT_FAILURE_THRESHOLD", "5")))
    OPENAI_CIRCUIT_COOLDOWN_SECONDS = max(1, int(os.getenv("OPENAI_CIRCUIT_COOLDOWN_SECONDS", "90")))
    OPENAI_INPUT_COST_PER_MILLION = float(os.getenv("OPENAI_INPUT_COST_PER_MILLION", "0.15"))
    OPENAI_OUTPUT_COST_PER_MILLION = float(os.getenv("OPENAI_OUTPUT_COST_PER_MILLION", "0.60"))
    # Optional model-specific rates: {"model-id":{"input_per_million":1,"output_per_million":2,"cached_input_per_million":0.2}}
    try:
        OPENAI_MODEL_PRICING = json.loads(os.getenv("OPENAI_MODEL_PRICING_JSON", "{}"))
        if not isinstance(OPENAI_MODEL_PRICING, dict):
            OPENAI_MODEL_PRICING = {}
    except (TypeError, ValueError):
        OPENAI_MODEL_PRICING = {}
    BANK_OPENAI_CALL_INTERVAL_SECONDS = max(0.0, float(os.getenv("BANK_OPENAI_CALL_INTERVAL_SECONDS", "2")))
    QUESTION_SECONDS = int(os.getenv("QUESTION_SECONDS", "60"))
    QUESTION_SECONDS_EASY = int(os.getenv("QUESTION_SECONDS_EASY", str(QUESTION_SECONDS)))
    QUESTION_SECONDS_MEDIUM = int(os.getenv("QUESTION_SECONDS_MEDIUM", "90"))
    QUESTION_SECONDS_HARD = int(os.getenv("QUESTION_SECONDS_HARD", "120"))
    HINTS_PER_TEST = max(0, int(os.getenv("HINTS_PER_TEST", "3")))
    # Local development commonly creates many short-lived attempts while UI
    # and generation behavior are tested. Production keeps the tighter abuse
    # limit unless explicitly overridden.
    START_TEST_RATE_LIMIT = max(1, int(os.getenv("START_TEST_RATE_LIMIT", "100" if APP_ENV == "development" else "10")))
    START_TEST_RATE_WINDOW_SECONDS = max(60, int(os.getenv("START_TEST_RATE_WINDOW_SECONDS", "3600")))
    TIMEOUT_GRACE_SECONDS = int(os.getenv("TIMEOUT_GRACE_SECONDS", "3"))
    ABANDON_AFTER_SECONDS = int(os.getenv("ABANDON_AFTER_SECONDS", "180"))
    WORKER_POLL_SECONDS = float(os.getenv("WORKER_POLL_SECONDS", "2"))
    MAX_JOB_ATTEMPTS = int(os.getenv("MAX_JOB_ATTEMPTS", "3"))
    WORKER_HEARTBEAT_SECONDS = max(2, int(os.getenv("WORKER_HEARTBEAT_SECONDS", "10")))
    WORKER_STALE_SECONDS = max(10, int(os.getenv("WORKER_STALE_SECONDS", "45")))
    RECENT_QUESTION_HISTORY_LIMIT = max(1, int(os.getenv("RECENT_QUESTION_HISTORY_LIMIT", "30")))
    HINT_CACHE_TTL_SECONDS = max(15, int(os.getenv("HINT_CACHE_TTL_SECONDS", "120")))

    @classmethod
    def validate(cls, app):
        uri = app.config.get("SQLALCHEMY_DATABASE_URI", "")
        if not uri.startswith("mysql+pymysql://"):
            raise RuntimeError("DATABASE_URL must use MySQL with the mysql+pymysql:// scheme")
        configured_models=(app.config.get("OPENAI_MODEL",""),*app.config.get("OPENAI_FALLBACK_MODELS",()))
        if not all(configured_models):
            raise RuntimeError("OPENAI_MODEL must be configured")
        if app.config["APP_ENV"] == "production":
            errors = []
            if app.config["SECRET_KEY"] == "development-only-change-me": errors.append("SECRET_KEY")
            if app.config["JWT_SECRET"] == "dev-secret-change-me": errors.append("JWT_SECRET")
            if app.config["SINGLE_USER_MODE"]: errors.append("SINGLE_USER_MODE must be false")
            # Demo fixtures are never acceptable in the production live-
            # generation architecture.
            if app.config["ALLOW_DEMO_QUESTIONS"]: errors.append("ALLOW_DEMO_QUESTIONS must be false")
            if errors:
                raise RuntimeError("Unsafe production configuration: " + ", ".join(errors))
