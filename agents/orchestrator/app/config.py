import os

from dotenv import load_dotenv

load_dotenv()


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


LLM_MODEL = os.environ.get("LLM_MODEL", "gpt-4o-mini")
LOG_LEVEL = os.environ.get("LOG_LEVEL", "INFO").upper()

ENV = os.environ.get("ENV", "dev").strip().lower()
LEARNING_HUB_TEST_ACCESS_EMAILS = frozenset(
    email.strip().casefold()
    for email in os.environ.get("LEARNING_HUB_TEST_ACCESS_EMAILS", "").split(",")
    if email.strip()
)
_ALLOW_FAKE_CAMERA_REQUESTED = os.environ.get("ALLOW_FAKE_CAMERA", "false").strip().lower() in {
    "1", "true", "yes", "on",
}
if ENV == "production" and _ALLOW_FAKE_CAMERA_REQUESTED:
    raise RuntimeError(
        "Unsafe configuration: ALLOW_FAKE_CAMERA cannot be enabled when ENV=production."
    )
# Test and development environments may opt in. All other environments ignore
# the flag, and snapshot handling independently rejects simulated evidence.
ALLOW_FAKE_CAMERA = ENV in {"dev", "test"} and _ALLOW_FAKE_CAMERA_REQUESTED
DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    if ENV != "dev":
        raise RuntimeError("DATABASE_URL is not set. Configure it before starting the orchestrator outside of ENV=dev.")
    DATABASE_URL = "mysql+pymysql://root:root@localhost:3306/digidara_registry"  # local dev only

# An agent must have heartbeated within this window to be treated as live.
# Never trust the `status` column alone — a crashed agent can leave it
# "healthy" forever otherwise.
HEARTBEAT_TTL_SECONDS = _int("HEARTBEAT_TTL_SECONDS", 90)
HEARTBEAT_INTERVAL_SECONDS = _int("HEARTBEAT_INTERVAL_SECONDS", 30)

AGENT_CALL_TIMEOUT_SECONDS = _int("AGENT_CALL_TIMEOUT_SECONDS", 30)
APTITUDE_CREATE_TEST_TIMEOUT_SECONDS = _int("APTITUDE_CREATE_TEST_TIMEOUT_SECONDS", 210)
MOCK_INTERVIEW_GENERATION_TIMEOUT_SECONDS = _int("MOCK_INTERVIEW_GENERATION_TIMEOUT_SECONDS", 180)
# Capstone grading (docx + zip -> parse, run, several LLM reviews, viva questions) and a fresh viva question set
# take a minute or more; nginx allows 240s, so stay just under it.
CAPSTONE_LONG_ACTION_TIMEOUT_SECONDS = _int("CAPSTONE_LONG_ACTION_TIMEOUT_SECONDS", 230)
# Capstone actions that make one or more LLM calls (topic generation with a
# repeat check, the tool-calling project Q&A, requirements writing). The
# ordinary 30s budget cut these off mid-answer and the chat showed a canned
# reminder instead of the answer.
CAPSTONE_LLM_ACTION_TIMEOUT_SECONDS = _int("CAPSTONE_LLM_ACTION_TIMEOUT_SECONDS", 120)
COMMUNICATION_LONG_ACTION_TIMEOUT_SECONDS = _int("COMMUNICATION_LONG_ACTION_TIMEOUT_SECONDS", 150)
