import hashlib
import hmac
import io
import json
import time
import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest
from app import config
from app.auth import service_auth
from app.auth.security import create_access_token
from app.gateway import routes as gateway
from app.models import AgentRegistry, TokenUsageEvent, User
from app.registry import service
from app.schemas import AgentRegisterRequest

PAYLOAD = dict(agent_name="test-agent", version="v1", endpoint="http://localhost:8000/api/invoke", description="Test agent", input_schema={})

def signed(client, method, path, payload=None, age=0, headers=None):
    body = json.dumps(payload).encode() if payload is not None else b""
    timestamp, request_id = str(int(time.time()) - age), uuid.uuid4().hex
    canonical = "\n".join((timestamp, request_id, method, path.split("?")[0], hashlib.sha256(body).hexdigest()))
    signature = hmac.new(service_auth.AGENT_SHARED_SECRET.encode(), canonical.encode(), hashlib.sha256).hexdigest()
    signed_headers = {"content-type": "application/json", "x-agent-timestamp": timestamp, "x-agent-request-id": request_id, "x-agent-signature": signature}
    signed_headers.update(headers or {})
    return client.request(method, path, content=body, headers=signed_headers)

def test_registration_upsert_and_deregistration(client):
    assert signed(client, "POST", "/registry/register", PAYLOAD).status_code == 201
    updated = dict(PAYLOAD, endpoint="http://localhost:9000/api/invoke")
    assert signed(client, "POST", "/registry/register", updated).status_code == 201
    rows = signed(client, "GET", "/registry/agents").json()
    assert len(rows) == 1
    assert rows[0]["endpoint"] == updated["endpoint"]
    path = "/registry/deregister?agent_name=test-agent&version=v1"
    assert signed(client, "DELETE", path).status_code == 200
    assert signed(client, "DELETE", path).status_code == 404
    assert service.resolve_healthy("test-agent") is None


def test_aptitude_source_injection_discards_untrusted_browser_content(monkeypatch):
    from app.learn import service as learn_service

    expected_lesson = {
        "course": "aptitude-quant", "lesson": "percentages",
        "agent_category": "Quantitative Aptitude", "agent_topic": "Percentages",
        "title": "Percentages", "takeaways": ["Percent means per hundred"],
    }
    expected_source = {**expected_lesson, "formulas": "x% = x/100"}
    calls = []

    def lesson_context(course, lesson, user_id=None):
        calls.append(("lesson_context", course, lesson, user_id))
        return expected_lesson

    def sources():
        calls.append(("aptitude_sources",))
        return [expected_source]

    def studied_topics(user_id):
        calls.append(("studied_topics", user_id))
        return ["Percentages"]

    monkeypatch.setattr(learn_service, "aptitude_lesson_context", lesson_context)
    monkeypatch.setattr(learn_service, "aptitude_sources", sources)
    monkeypatch.setattr(learn_service, "completed_aptitude_topics", studied_topics)
    envelope = {"action": "create_test", "payload": {
        "contextual_lesson": {"course": "aptitude-quant", "lesson": "percentages", "completed": True},
        "lesson_context": {"body": "attacker markdown"}, "aptitude_sources": [{"title": "spoofed"}],
        "studied_topics": ["not true"],
    }}
    gateway._add_aptitude_sources(envelope, "verified-user")
    assert envelope["payload"]["lesson_context"] == expected_lesson
    assert envelope["payload"]["contextual_lesson"] == {
        "course": "aptitude-quant",
        "lesson": "percentages",
        "title": "Percentages",
        "category": "Quantitative Aptitude",
        "topic": "Percentages",
    }
    assert envelope["payload"]["aptitude_sources"] == [expected_source]
    assert envelope["payload"]["studied_topics"] == ["Percentages"]
    assert calls == [
        ("lesson_context", "aptitude-quant", "percentages", "verified-user"),
        ("aptitude_sources",),
        ("studied_topics", "verified-user"),
    ]


def test_incomplete_lesson_rejected_even_with_browser_completed_flag(monkeypatch):
    from fastapi import HTTPException
    from app.learn import service as learn_service

    monkeypatch.setattr(learn_service, "_done", lambda user_id: set())
    envelope = {"action": "create_test", "payload": {
        "mode": "category_practice",
        "contextual_lesson": {"course": "aptitude-quant", "lesson": "percentages", "completed": True},
    }}
    with pytest.raises(HTTPException) as exc_info:
        gateway._add_aptitude_sources(envelope, "verified-user")
    assert exc_info.value.status_code == 409
    assert "Complete this lesson" in exc_info.value.detail


def test_completed_lesson_accepted_and_direct_and_chapter_practice_unaffected(monkeypatch):
    from app.learn import service as learn_service

    mapped_chapter = next(
        ch for ch in learn_service._outline(learn_service._course("aptitude-quant"), set())["chapters"]
        if ch.get("agent_category") and ch.get("agent_topics")
    )
    chapter_lessons = [item["id"] for item in mapped_chapter["lessons"]]
    monkeypatch.setattr(learn_service, "_done", lambda user_id: {
        ("aptitude-quant", "percentages"),
        *[("aptitude-quant", lid) for lid in chapter_lessons],
    })

    # Completed lesson is accepted
    lesson_env = {"action": "create_test", "payload": {
        "mode": "category_practice",
        "contextual_lesson": {"course": "aptitude-quant", "lesson": "percentages"},
    }}
    gateway._add_aptitude_sources(lesson_env, "verified-user")
    assert lesson_env["payload"]["lesson_context"]["lesson"] == "percentages"

    # Direct practice (Category Practice / Mixed Test) is unaffected
    direct_env = {"action": "create_test", "payload": {
        "mode": "category_practice",
        "category": "Quantitative Aptitude",
        "level": "Beginner",
    }}
    gateway._add_aptitude_sources(direct_env, "verified-user")
    assert "lesson_context" not in direct_env["payload"]
    assert "chapter_contexts" not in direct_env["payload"]

    # Chapter practice is unaffected
    chapter_env = {"action": "create_test", "payload": {
        "mode": "category_practice",
        "contextual_chapter": {"course": "aptitude-quant", "chapter": mapped_chapter["id"]},
    }}
    gateway._add_aptitude_sources(chapter_env, "verified-user")
    assert chapter_env["payload"]["contextual_chapter"]["chapter"] == mapped_chapter["id"]
    assert len(chapter_env["payload"]["chapter_contexts"]) == len(chapter_lessons)

def test_a_worker_exiting_does_not_delete_the_registration(client):
    # Each gunicorn worker deregisters when it exits; its siblings keep
    # serving and their next heartbeat brings the agent straight back.
    assert signed(client, "POST", "/registry/register", PAYLOAD).status_code == 201
    assert signed(client, "DELETE", "/registry/deregister?agent_name=test-agent&version=v1").status_code == 200
    assert service.resolve_healthy("test-agent") is None
    assert signed(client, "POST", "/registry/heartbeat", {"agent_name": "test-agent", "version": "v1"}).status_code == 200
    assert service.resolve_healthy("test-agent") is not None

def test_traffic_still_reaches_an_agent_whose_heartbeat_is_a_little_late(client, database):
    service.register(AgentRegisterRequest(**PAYLOAD))
    with database() as session:
        row = session.get(AgentRegistry, ("test-agent", "v1"))
        row.last_heartbeat = datetime.utcnow() - timedelta(seconds=config.HEARTBEAT_TTL_SECONDS + 10)
        session.commit()
    assert service.resolve_healthy("test-agent") is None
    assert service.resolve_for_traffic("test-agent").endpoint == PAYLOAD["endpoint"]

def test_traffic_stops_after_the_grace_period(client, database):
    service.register(AgentRegisterRequest(**PAYLOAD))
    with database() as session:
        row = session.get(AgentRegistry, ("test-agent", "v1"))
        row.last_heartbeat = datetime.utcnow() - timedelta(seconds=service.TRAFFIC_GRACE_SECONDS + 10)
        session.commit()
    assert service.resolve_for_traffic("test-agent") is None
    assert service.resolve_for_traffic("never-registered") is None

def test_heartbeat_resyncs_a_stale_endpoint(client):
    """register() only runs once at process boot -- a long-lived agent whose
    AGENT_PUBLIC_URL was corrected after it last started must self-heal via
    its next heartbeat, not stay stuck on the endpoint it booted with."""
    assert signed(client, "POST", "/registry/register", PAYLOAD).status_code == 201
    heartbeat_payload = {"agent_name": "test-agent", "version": "v1", "endpoint": "http://job-agent:5020/api/invoke"}
    assert signed(client, "POST", "/registry/heartbeat", heartbeat_payload).status_code == 200
    rows = signed(client, "GET", "/registry/agents").json()
    assert rows[0]["endpoint"] == "http://job-agent:5020/api/invoke"

def test_heartbeat_without_endpoint_leaves_it_unchanged(client):
    """Older/unpatched agent clients that don't send `endpoint` in their
    heartbeat body must keep working exactly as before."""
    assert signed(client, "POST", "/registry/register", PAYLOAD).status_code == 201
    assert signed(client, "POST", "/registry/heartbeat", {"agent_name": "test-agent", "version": "v1"}).status_code == 200
    rows = signed(client, "GET", "/registry/agents").json()
    assert rows[0]["endpoint"] == PAYLOAD["endpoint"]

@pytest.mark.parametrize("method,path", [("POST", "/registry/register"), ("POST", "/registry/heartbeat"), ("GET", "/registry/agents"), ("DELETE", "/registry/deregister?agent_name=x&version=v1")])
def test_registry_requires_signature(client, method, path):
    assert client.request(method, path, json=PAYLOAD).status_code == 401

@pytest.mark.parametrize("age,headers", [(1000, {}), (-1000, {}), (0, {"x-agent-signature": "invalid"}), (0, {"x-agent-timestamp": "bad"})])
def test_invalid_registry_signatures(client, age, headers):
    assert signed(client, "POST", "/registry/register", PAYLOAD, age, headers).status_code == 401
    assert service.list_all() == []

def test_replay_and_body_tampering(client):
    response = signed(client, "POST", "/registry/register", PAYLOAD)
    request = response.request
    assert client.request("POST", request.url, content=request.content, headers=request.headers).status_code == 401
    assert client.request("POST", request.url, content=b"{}", headers=request.headers).status_code == 401

def test_stale_and_unhealthy_agents_excluded_until_heartbeat(client, database):
    service.register(AgentRegisterRequest(**PAYLOAD))
    with database() as session:
        row = session.get(AgentRegistry, ("test-agent", "v1"))
        row.last_heartbeat = datetime.utcnow() - timedelta(seconds=config.HEARTBEAT_TTL_SECONDS + 10)
        session.commit()
    assert service.resolve_healthy("test-agent") is None
    assert signed(client, "GET", "/registry/agents?healthy_only=true").json() == []
    assert signed(client, "POST", "/registry/heartbeat", {"agent_name": "test-agent", "version": "v1"}).status_code == 200
    assert service.resolve_healthy("test-agent") is not None
    service.mark_unhealthy("test-agent", "v1")
    assert service.list_healthy() == []
    assert signed(client, "POST", "/registry/heartbeat", {"agent_name": "missing", "version": "v1"}).status_code == 404

@pytest.fixture
def upstream(client, database, monkeypatch):
    service.register(AgentRegisterRequest(**PAYLOAD))
    with database() as session:
        session.add(User(id="learner", name="Learner", email="learner@example.test", token_balance=1000))
        session.commit()
    # `responses`, when set, is answered in order before falling back to `response`.
    remote = SimpleNamespace(calls=[], timeouts=[], response=httpx.Response(200, json={"ok": True}), responses=[], error=None)
    class FakeClient:
        def __init__(self, **kwargs): remote.timeouts.append(kwargs.get("timeout"))
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, **kwargs):
            remote.calls.append((url, kwargs))
            if remote.error: raise remote.error
            return remote.responses.pop(0) if remote.responses else remote.response
    monkeypatch.setattr(gateway.httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(gateway, "ALLOWED_AGENT_HOSTS", {"localhost"})
    return remote

def invoke(client, action="generate", token=True, **kwargs):
    headers = kwargs.pop("headers", {})
    if token: headers["authorization"] = "Bearer " + create_access_token("learner")
    return client.post("/gateway/agents/test-agent/invoke", json={"action": action, **kwargs}, headers=headers)

@pytest.mark.parametrize("headers", [{}, {"authorization": "Bearer forged"}])
def test_gateway_rejects_missing_or_invalid_token(client, upstream, headers):
    assert invoke(client, token=False, headers=headers).status_code == 401
    assert upstream.calls == []

def test_public_health_does_not_forward_forged_identity_or_charge(client, upstream, database):
    assert invoke(client, "health", token=False, headers={"x-digidara-user-id": "victim"}).status_code == 200
    assert "x-digidara-user-id" not in upstream.calls[0][1]["headers"]
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000

@pytest.mark.parametrize("action", ["ensure_session", "ensure_profile", "bridge_identity"])
def test_identity_bridge_overwrites_client_identity(client, upstream, database, action):
    # Every agent's identity bridge: a learner is never handed another
    # learner's agent session for sending their user id or email.
    assert invoke(client, action, payload={"user_id": "victim", "name": "Victim", "email": "victim@example.test"}).status_code == 200
    forwarded = upstream.calls[0][1]
    assert forwarded["headers"]["x-digidara-user-id"] == "learner"
    assert "authorization" not in forwarded["headers"]
    assert json.loads(forwarded["content"])["payload"]["email"] == "learner@example.test"
    assert json.loads(forwarded["content"])["payload"]["user_id"] == "learner"
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000


def test_gateway_derives_admin_header_from_platform_user(client, upstream, database):
    assert invoke(client, "get_profile", headers={"x-digidara-is-admin": "true"}).status_code == 200
    assert upstream.calls[-1][1]["headers"]["x-digidara-is-admin"] == "false"

    with database() as session:
        session.get(User, "learner").is_admin = True
        session.commit()

    assert invoke(client, "admin_list_jobs").status_code == 200
    assert upstream.calls[-1][1]["headers"]["x-digidara-is-admin"] == "true"


@pytest.mark.parametrize(
    "action",
    ["get_saved_jobs", "get_hidden_jobs", "admin_get_automation", "admin_update_automation"],
)
def test_job_database_actions_are_not_billed(client, upstream, database, action):
    assert invoke(client, action).status_code == 200
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000

FREE_APTITUDE_AND_MOCK_ACTIONS = [
    "dashboard", "history", "history_detail", "profile", "analytics", "mixed_test_config",
    "save_mixed_test_config", "daily_usage", "active_interview", "status", "download_report",
    "record_focus_event", "question", "answer", "skip", "abandon", "exit_interview",
    "transcribe_preview", "speaking_transcribe_preview",
]
LLM_ACTIONS = ["create_test", "hint", "results", "start_interview", "submit_answer", "end_interview", "transcribe_audio"]


@pytest.mark.parametrize("action", FREE_APTITUDE_AND_MOCK_ACTIONS)
def test_aptitude_and_mock_interview_non_llm_actions_are_not_billed(client, upstream, database, action):
    assert invoke(client, action).status_code == 200
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000


@pytest.mark.parametrize("action", FREE_APTITUDE_AND_MOCK_ACTIONS)
def test_free_actions_still_work_with_an_empty_balance(client, upstream, database, action):
    with database() as session:
        session.get(User, "learner").token_balance = 0
        session.commit()
    assert invoke(client, action).status_code == 200


@pytest.mark.parametrize("action", LLM_ACTIONS)
def test_llm_actions_stay_billable(client, upstream, database, action):
    assert action not in gateway.FREE_ACTIONS
    assert invoke(client, action).status_code == 200
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000 - gateway.TOKEN_COST_PER_CALL


@pytest.mark.parametrize("reported,cost", [("25", 25), ("bad", gateway.TOKEN_COST_PER_CALL), ("0", gateway.TOKEN_COST_PER_CALL)])
def test_billing_and_binary_response_forwarding(client, upstream, database, reported, cost):
    upstream.response = httpx.Response(201, content=b"%PDF-test", headers={"content-type": "application/pdf", "content-disposition": "attachment; filename=report.pdf", "x-tokens-used": reported})
    response = invoke(client)
    assert response.status_code == 201 and response.content == b"%PDF-test"
    assert response.headers["content-type"] == "application/pdf"
    assert "report.pdf" in response.headers["content-disposition"]
    assert upstream.calls[0][0] == PAYLOAD["endpoint"]
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000 - cost
        # Each charge is recorded for the monthly usage in Settings.
        events = session.query(TokenUsageEvent).filter_by(user_id="learner").all()
        assert [(e.agent_name, e.tokens) for e in events] == [("test-agent", cost)]


@pytest.mark.parametrize("status", [400, 401, 404, 429, 500, 503])
def test_a_failed_agent_call_costs_the_learner_nothing(client, upstream, database, status):
    upstream.response = httpx.Response(status, json={"error": "failed", "code": "generation_failed"}, headers={"x-tokens-used": "40"})
    assert invoke(client, "generate").status_code == status
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000
        assert session.query(TokenUsageEvent).filter_by(user_id="learner").count() == 0


def test_gateway_forwards_multipart_upload_bytes_unchanged(client, upstream):
    response = client.post(
        "/gateway/agents/test-agent/invoke",
        data={
            "action": "analyze_upload",
            "payload": '{"user_id":"learner"}',
        },
        files={
            "file": ("resume.txt", io.BytesIO(b"resume upload bytes"), "text/plain"),
        },
        headers={"authorization": "Bearer " + create_access_token("learner")},
    )

    assert response.status_code == 200
    forwarded = upstream.calls[-1][1]
    assert forwarded["headers"]["content-type"].startswith("multipart/form-data")
    assert b"resume upload bytes" in forwarded["content"]

@pytest.mark.parametrize("condition,status", [("unhealthy", 503), ("host", 403), ("balance", 402), ("deleted", 401)])
def test_gateway_blocks_unavailable_or_unauthorized_calls(client, upstream, database, condition, status):
    with database() as session:
        if condition == "unhealthy": session.get(AgentRegistry, ("test-agent", "v1")).status = "unhealthy"
        if condition == "host": session.get(AgentRegistry, ("test-agent", "v1")).endpoint = "http://untrusted.test/invoke"
        if condition == "balance": session.get(User, "learner").token_balance = 0
        if condition == "deleted": session.delete(session.get(User, "learner"))
        session.commit()
    assert invoke(client).status_code == status
    assert upstream.calls == []

def test_unreachable_agent_returns_502_without_charge(client, upstream, database):
    upstream.error = httpx.ConnectError("offline")
    assert invoke(client).status_code == 502
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000


def test_agent_timeout_reports_timeout_without_charge(client, upstream, database):
    upstream.error = httpx.ReadTimeout("batch still running")
    response = invoke(client, "create_test", payload={})
    assert response.status_code == 504
    assert "did not complete" in response.json()["detail"]
    with database() as session:
        assert session.get(User, "learner").token_balance == 1000


def test_batch_create_uses_longer_gateway_timeout(client, upstream, monkeypatch):
    monkeypatch.setattr(gateway, "ALLOWED_AGENT_HOSTS", {"localhost"})
    service.register(AgentRegisterRequest(**dict(PAYLOAD, agent_name="aptitude_agent")))
    response = client.post(
        "/gateway/agents/aptitude_agent/invoke",
        json={"action": "create_test", "payload": {}},
        headers={"authorization": "Bearer " + create_access_token("learner")},
    )
    assert response.status_code == 200
    assert upstream.timeouts[-1] == config.APTITUDE_CREATE_TEST_TIMEOUT_SECONDS
    assert invoke(client, "health", token=False).status_code == 200
    assert upstream.timeouts[-1] == config.AGENT_CALL_TIMEOUT_SECONDS


def test_mock_interview_generation_uses_longer_gateway_timeout(client, upstream, monkeypatch):
    monkeypatch.setattr(gateway, "ALLOWED_AGENT_HOSTS", {"localhost"})
    service.register(AgentRegisterRequest(**dict(PAYLOAD, agent_name="mock_interview_agent")))
    headers = {"authorization": "Bearer " + create_access_token("learner")}
    for action in ("start_interview", "end_interview"):
        response = client.post(
            "/gateway/agents/mock_interview_agent/invoke",
            json={"action": action, "payload": {}},
            headers=headers,
        )
        assert response.status_code == 200
        assert upstream.timeouts[-1] == config.MOCK_INTERVIEW_GENERATION_TIMEOUT_SECONDS


def test_capstone_grading_and_new_viva_attempts_get_the_long_timeout_but_other_actions_do_not(client, upstream, monkeypatch):
    monkeypatch.setattr(gateway, "ALLOWED_AGENT_HOSTS", {"localhost"})
    service.register(AgentRegisterRequest(**dict(PAYLOAD, agent_name="capstone_project_agent")))
    headers = {"authorization": "Bearer " + create_access_token("learner")}
    url = "/gateway/agents/capstone_project_agent/invoke"

    assert client.post(url, files={"docx_file": ("r.docx", b"x")}, data={"action": "upload_submission"}, headers=headers).status_code == 200
    assert upstream.timeouts[-1] == config.CAPSTONE_LONG_ACTION_TIMEOUT_SECONDS
    assert client.post(url, json={"action": "start_viva_attempt", "payload": {}}, headers=headers).status_code == 200
    assert upstream.timeouts[-1] == config.CAPSTONE_LONG_ACTION_TIMEOUT_SECONDS
    assert client.post(url, json={"action": "submit_viva_answer", "payload": {}}, headers=headers).status_code == 200
    assert upstream.timeouts[-1] == config.AGENT_CALL_TIMEOUT_SECONDS


def test_gateway_resolves_freshest_healthy_version(client, upstream, database):
    service.register(AgentRegisterRequest(**dict(PAYLOAD, version="v2", endpoint="http://localhost:9000/api/invoke")))
    with database() as session:
        session.get(AgentRegistry, ("test-agent", "v1")).last_heartbeat = datetime.utcnow() - timedelta(seconds=1)
        session.commit()
    assert invoke(client, "health", token=False).status_code == 200
    assert upstream.calls[-1][0] == "http://localhost:9000/api/invoke"
    service.mark_unhealthy("test-agent", "v2")
    assert invoke(client, "health", token=False).status_code == 200
    assert upstream.calls[-1][0] == PAYLOAD["endpoint"]


def test_an_account_that_must_verify_its_email_cannot_use_agents(client, upstream, database, monkeypatch):
    # With email verification on, the seeded learner (not yet verified) is refused
    # before anything reaches an agent or is charged; health stays public.
    monkeypatch.setenv("EMAIL_VERIFICATION_REQUIRED", "true")
    response = invoke(client, "generate")
    assert response.status_code == 403 and "verify your email" in response.json()["detail"]
    assert upstream.calls == []
    assert invoke(client, "health", token=False).status_code == 200
    with database() as session:
        session.get(User, "learner").email_verified = True
        session.commit()
    assert invoke(client, "generate").status_code == 200


def test_a_browser_supplied_learner_never_reaches_the_agent(monkeypatch):
    """Agents trust `learner` (Coding's level locks and its AI tutor's
    level-based help): when the gateway's own lookup fails, the agent gets no
    learner context, never the one the browser put in the body."""
    def broken(user_id, agent_name):
        raise RuntimeError("database down")

    monkeypatch.setattr(gateway.learner_service, "learner_context", broken)
    envelope = {"action": "tutor_chat", "payload": {}, "learner": {"level": "beginner"}}
    gateway._add_learner_context("codeforge_agent", envelope, "learner")
    assert "learner" not in envelope

    monkeypatch.setattr(gateway.learner_service, "learner_context", lambda user_id, agent_name: {"level": "hard"})
    envelope = {"action": "tutor_chat", "payload": {}, "learner": {"level": "beginner"}}
    gateway._add_learner_context("codeforge_agent", envelope, "learner")
    assert envelope["learner"]["level"] == "hard"
