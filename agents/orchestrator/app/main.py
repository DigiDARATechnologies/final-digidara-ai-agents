from app.logging_config import setup_logging

setup_logging()  # must run before importing modules below, so their loggers pick it up

import os  # noqa: E402

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from slowapi.errors import RateLimitExceeded  # noqa: E402
from slowapi.middleware import SlowAPIMiddleware  # noqa: E402

from app.auth.routes import router as auth_router  # noqa: E402
from app.auth import service as auth_service  # noqa: E402
from app.db import init_db  # noqa: E402
from app.gateway.routes import router as gateway_router  # noqa: E402
from app.orchestrator.routes import router as chat_router  # noqa: E402
from app.rate_limit import limiter  # noqa: E402
from app.registry.routes import router as registry_router  # noqa: E402
from app.billing.routes import router as billing_router  # noqa: E402
from app.admin.routes import router as admin_router  # noqa: E402
from app.chat_history.routes import router as chat_history_router  # noqa: E402
from app.agent_state.routes import router as agent_state_router  # noqa: E402
from app.a2a.routes import router as a2a_router  # noqa: E402
from app.learner.routes import router as learner_router  # noqa: E402
from app.organizations.routes import router as organizations_router  # noqa: E402
from app.voice.routes import router as voice_router  # noqa: E402
from app.conductor.routes import router as conductor_router  # noqa: E402
from app.links.routes import router as links_router  # noqa: E402
from app.proctoring.routes import router as proctoring_router  # noqa: E402
from app.knowledge.routes import router as knowledge_router  # noqa: E402
from app.courses.routes import router as courses_router  # noqa: E402
from app.learn.routes import router as learn_router  # noqa: E402
from app.career_checkup.routes import router as career_checkup_router  # noqa: E402
from app.hiring.routes import router as hiring_router  # noqa: E402
from app.monitoring import service as monitoring_service  # noqa: E402
from app.monitoring.middleware import IssueMiddleware  # noqa: E402
from app.monitoring.routes import router as monitoring_router  # noqa: E402

app = FastAPI(title="SkillDARA Orchestrator", version="1.0.0")

app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(IssueMiddleware)


@app.exception_handler(RateLimitExceeded)
async def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    response = JSONResponse({"detail": "Too many requests. Please slow down and try again shortly."}, status_code=429)
    # Every limit configured in this app is a "N per minute" window, so 60s
    # is always a correct (if occasionally conservative) worst case.
    response.headers["Retry-After"] = "60"
    return response


ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

# Each college's own address (<slug>.skilldara.com). The site calls the API on
# its own address, so this only matters when VITE_GATEWAY_API_URL points the
# browser at another host. Empty turns it off.
COLLEGE_ORIGIN_REGEX = os.environ.get("COLLEGE_ORIGIN_REGEX", r"https://[a-z0-9-]{3,40}\.skilldara\.com").strip() or None

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=COLLEGE_ORIGIN_REGEX,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(registry_router)
app.include_router(chat_router)
app.include_router(gateway_router)
app.include_router(billing_router)
app.include_router(admin_router)
app.include_router(chat_history_router)
app.include_router(agent_state_router)
app.include_router(learner_router)
app.include_router(organizations_router)
app.include_router(a2a_router)
app.include_router(voice_router)
app.include_router(conductor_router)
app.include_router(links_router)
app.include_router(proctoring_router)
app.include_router(knowledge_router)
app.include_router(courses_router)
app.include_router(learn_router)
app.include_router(career_checkup_router)
app.include_router(hiring_router)
app.include_router(monitoring_router)


@app.on_event("startup")
async def widen_thread_pool() -> None:
    """Blocking work (database, voice, Boss's streamed answers) runs in this
    worker's thread pool. Its default of 40 threads filled up at busy times --
    a voice or chat stream holds a thread while it plays -- and every other
    request then waited for a free one."""
    import anyio.to_thread

    anyio.to_thread.current_default_thread_limiter().total_tokens = int(os.environ.get("ORCHESTRATOR_THREADS", "120"))


@app.on_event("startup")
def on_startup() -> None:
    init_db()
    # Boss's memory (mem0) loads in the background in every worker.
    from app.orchestrator import boss_memory

    boss_memory.warm_up()
    auth_service.seed_admin_from_env()
    monitoring_service.install_log_handler()


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
