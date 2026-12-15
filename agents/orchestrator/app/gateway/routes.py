import logging
import json
import os
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app import config
from app.auth.agent_signing import sign_headers
from app.auth.security import decode_access_token
from app.auth import service as auth_service
from app.auth.verified import ensure_verified
from app.english_only import ENGLISH_ONLY_MESSAGE, contains_non_english
from app.learner import levels as level_rules
from app.learner import service as learner_service
from app import rate_limit
from app.monitoring import service as monitoring
from app.proctoring import service as proctoring_service
from app.registry import service as registry_service

logger = logging.getLogger("orchestrator.gateway")
router = APIRouter(prefix="/gateway", tags=["gateway"])

# Registration itself has no way to know an agent's endpoint is legitimate
# beyond the shared secret, and the `action: "health"` branch below is
# intentionally unauthenticated — so without this check, anyone who can
# register an agent (or tamper with one's registered endpoint) can make this
# gateway proxy a request to an arbitrary host on the internal network.
# Every real agent endpoint is a loopback service on this box or an internal
# hostname; nothing else should ever be reachable through here.
#
# The fallback below must list every agent's actual Compose service hostname
# (see docker-compose.yml / each agent's AGENT_PUBLIC_URL), not just
# "127.0.0.1,localhost" -- an env var that's unset or reset to a bare
# default silently 403s every agent except whichever ones a deploy script
# has separately patched in (see scripts/prepare-production-env.sh's
# job-agent-specific repair), which is exactly the class of bug that script
# had to work around after the fact. Keep this in sync with
# agents/orchestrator/.env.example's ALLOWED_AGENT_HOSTS.
_KNOWN_AGENT_HOSTS = {
    "capstone-agent", "codeforge-agent", "communication-agent", "aptitude-agent",
    "resume-builder-agent", "certificate-agent", "job-agent", "mock-interview-agent",
    "127.0.0.1", "localhost",
}
# Keep explicitly configured hosts while retaining the trusted Compose service
# names. A shortened local .env must not make registered agents unusable after a
# restart; only these fixed internal names are ever added.
ALLOWED_AGENT_HOSTS = _KNOWN_AGENT_HOSTS | {
    h.strip() for h in os.environ.get("ALLOWED_AGENT_HOSTS", "").split(",") if h.strip()
}

# Used only as a fallback when an agent hasn't yet been upgraded to report
# its real per-call token usage via the X-Tokens-Used response header (see
# aptitude_agent's app/services/usage_service.py for the reference
# implementation). New accounts start with 50,000 (see app/models.py),
# topped up via Razorpay (app/billing/routes.py).
CAPSTONE_LLM_ACTIONS = {
    "topic_intake_turn",
    "check_eligibility_free",
    "choose_topic",
    "confirm_timer",
    "ask_project_question",
}
TOKEN_COST_PER_CALL = int(os.environ.get("TOKEN_COST_PER_CALL", "100"))

# Background bookkeeping/status calls the UI fires on its own -- opening
# Settings, refreshing an "online" indicator, listing a static catalog --
# not something the user actually asked for, and none of them invoke an
# LLM. Only genuine agent interactions get billed.
FREE_ACTIONS = {
    "ensure_session", "usage_summary", "list_courses", "list_languages",
    "ensure_profile", "get_thread_status", "getThreadStatus", "regrade_offers",
    # Communication Coach's identity bridge, like the others: opening the
    # agent costs nothing and works with no points left.
    "bridge_identity",
    # Job Agent actions are database/scraper operations and do not invoke an
    # LLM. Keeping them free avoids applying the legacy per-call fallback to
    # deterministic reads, uploads, moderation and ingestion controls.
    "get_profile", "update_profile", "upload_resume", "download_resume", "get_categories",
    "get_feed", "get_saved_jobs", "get_hidden_jobs", "job_action", "chat",
    "get_applications", "export_user_data", "delete_user_data",
    "admin_list_users",
    "admin_update_plan", "admin_list_sources", "admin_create_source",
    "admin_update_source_status", "admin_run_source", "admin_list_runs",
    "admin_list_jobs", "admin_create_job", "admin_update_job_status",
    "admin_bulk_update_job_status", "admin_list_categories",
    "admin_greenhouse_companies", "admin_greenhouse_summary",
    "admin_greenhouse_pending_companies", "admin_greenhouse_revalidate",
    "admin_greenhouse_sync", "admin_greenhouse_run", "admin_apify_status",
    "admin_apify_actors", "admin_apify_run", "admin_tn_coverage",
    "admin_get_automation", "admin_update_automation",
    # Aptitude and Mock Interview reads and bookkeeping. None of these calls
    # an LLM; an action that reports no tokens would otherwise be charged the
    # flat TOKEN_COST_PER_CALL, so opening a dashboard or answering a
    # question cost tokens. Actions that do call an LLM (create_test, hint,
    # results, start_interview, submit_answer, end_interview) stay billable.
    "dashboard", "history", "history_detail", "profile", "analytics", "analyze_resume",
    # Mock Interview's live answer preview on phones: re-transcribes the answer
    # so far every few seconds while the candidate speaks. Charging each one
    # as a call would bill a single answer many times over; the answer of
    # record (transcribe_audio, on submit) stays billable.
    "transcribe_preview",
    # Phase 2 readiness: a read of the learner's own progress, no LLM call.
    "get_student_summary",
    # Coding Practice: reopening the AI tutor's conversation is a read; the
    # tutor's replies (tutor_chat) stay billable at their real token cost.
    "tutor_history",
    # Coding Practice: the orchestrator telling the agent a proctored session ended.
    "proctoring_check",
    # The same live preview for the Communication Coach's spoken answers.
    "speaking_transcribe_preview",
    "mixed_test_config", "save_mixed_test_config", "daily_usage",
    "active_interview", "status", "download_report", "record_focus_event",
    # State changes with no LLM call: questions are served from the batch
    # generated by create_test, and answers are graded locally.
    "question", "answer", "skip", "abandon", "exit_interview",
    # Capstone: closes a viva attempt whose 20 minutes ran out. No LLM call.
    "viva_time_up",
}


# Actions whose payload identity (user_id, name, email, mobile) the gateway
# overwrites with the verified account's before forwarding.
# Every agent's identity bridge must be here: an agent that trusts the
# payload would otherwise give any signed-in user another learner's session
# just for their email (AI Certification's and Resume Builder's
# `ensure_profile`, Communication Coach's `bridge_identity`).
IDENTITY_ACTIONS = frozenset({"ensure_session", "ensure_profile", "bridge_identity", "get_student_summary", "regrade_offers",
                              # Coding Practice looks the learner up by this email.
                              "proctoring_check"})


def _resolve_agent(agent_name: str):
    """The live registry row for agent_name, or the gateway's 503/403."""
    agent = registry_service.resolve_for_traffic(agent_name)
    if agent is None:
        raise HTTPException(503, f"Agent {agent_name!r} is not registered or its heartbeat is stale.")

    host = urlparse(agent.endpoint).hostname
    if host not in ALLOWED_AGENT_HOSTS:
        logger.warning(
            "blocked gateway invoke to disallowed host: agent=%s endpoint=%s host=%s", agent_name, agent.endpoint, host
        )
        raise HTTPException(403, f"Registered endpoint for {agent_name!r} is not on an allowed host.")
    return agent


def _add_learner_context(agent_name: str, envelope: dict, user_id: str, organization_id: str | None = None) -> None:
    """Phase 2: every agent receives the learner's target role, skills,
    degree and their level with that agent as the envelope's `learner`
    field. Agents read only `action` and `payload`, so the extra top-level
    field is ignored by any agent that does not use it yet; it is part of the
    signed body. For actions that take a difficulty, the level also fills in
    `payload.difficulty` when the browser did not choose one."""
    # Never the browser's own `learner`: agents trust this field (Coding's
    # level locks, the AI tutor's level-based help), so when the lookup below
    # fails the agent must get no learner context rather than a forged one.
    envelope.pop("learner", None)
    try:
        context = learner_service.learner_context(user_id, agent_name)
    except Exception:
        logger.warning("learner context unavailable for agent=%s", agent_name, exc_info=True)
        return
    # Set by the gateway from the membership; None for a learner on their own.
    context["organization_id"] = organization_id
    envelope["learner"] = context
    payload = envelope.get("payload")
    if (
        isinstance(payload, dict)
        and context.get("difficulty")
        and envelope.get("action") in level_rules.DIFFICULTY_ACTIONS.get(agent_name, frozenset())
        and not payload.get("difficulty")
    ):
        payload["difficulty"] = context["difficulty"]


def _add_proctoring_context(agent_name: str, envelope: dict, user_id: str) -> None:
    """Coding Practice runs Hard/Professional practice and assessments only
    inside an active camera-proctored session. The browser names its session
    (payload.proctor_session_id); the agent gets that session's real status,
    and only when it is the caller's own -- never a `proctoring` field the
    browser wrote itself."""
    envelope.pop("proctoring", None)
    if agent_name != proctoring_service.CODEFORGE_AGENT:
        return
    payload = envelope.get("payload")
    session_id = payload.get("proctor_session_id") if isinstance(payload, dict) else None
    try:
        state = proctoring_service.envelope_state(user_id, agent_name, session_id)
    except Exception:
        logger.warning("proctoring context unavailable for agent=%s", agent_name, exc_info=True)
        return
    if state is not None:
        envelope["proctoring"] = state


def _add_aptitude_sources(envelope: dict, user_id: str) -> None:
    """Attach only server-resolved Learning Hub material to Aptitude tests."""
    if envelope.get("action") != "create_test":
        return
    from app.learn import service as learn_service

    payload = envelope.get("payload")
    if not isinstance(payload, dict):
        return
    # Browser-supplied markdown, source catalogs, and completion claims are never trusted.
    payload.pop("aptitude_sources", None)
    payload.pop("studied_topics", None)
    payload.pop("lesson_context", None)
    payload.pop("chapter_contexts", None)
    contextual = payload.get("contextual_lesson")
    contextual_chapter = payload.get("contextual_chapter")
    if contextual and contextual_chapter:
        raise HTTPException(400, "Choose either lesson practice or chapter practice.")
    if contextual:
        if not isinstance(contextual, dict):
            raise HTTPException(400, "The selected Learning Hub lesson is invalid.")
        course = str(contextual.get("course") or "")
        lesson_id = str(contextual.get("lesson") or "")
        try:
            resolved_lesson = learn_service.aptitude_lesson_context(
                course, lesson_id, user_id=user_id
            )
        except learn_service.LearnError as exc:
            raise HTTPException(exc.status_code, exc.message) from exc
        payload["contextual_lesson"] = {
            "course": resolved_lesson["course"],
            "lesson": resolved_lesson["lesson"],
            "title": resolved_lesson["title"],
            "category": resolved_lesson["agent_category"],
            "topic": resolved_lesson["agent_topic"],
        }
        payload["lesson_context"] = resolved_lesson
    if contextual_chapter:
        if not isinstance(contextual_chapter, dict):
            raise HTTPException(400, "The selected Learning Hub chapter is invalid.")
        try:
            resolved_chapter = learn_service.aptitude_chapter_context(
                user_id,
                str(contextual_chapter.get("course") or ""),
                str(contextual_chapter.get("chapter") or ""),
            )
        except learn_service.LearnError as exc:
            raise HTTPException(exc.status_code, exc.message) from exc
        payload["contextual_chapter"] = {
            "course": resolved_chapter["course"],
            "chapter": resolved_chapter["chapter"],
            "title": resolved_chapter["title"],
        }
        payload["chapter_contexts"] = resolved_chapter["lessons"]
    payload["aptitude_sources"] = learn_service.aptitude_sources()
    payload["studied_topics"] = learn_service.completed_aptitude_topics(user_id)


@router.post("/agents/{agent_name}/invoke")
async def invoke_registered_agent(agent_name: str, request: Request) -> Response:
    """Forward JSON or multipart bodies only to a live registry endpoint."""
    # Database work runs in a worker thread, never on the event loop: a
    # blocking call here used to hold up every other request of this worker
    # (voice, chat, all agents) while it ran.
    agent = await run_in_threadpool(_resolve_agent, agent_name)

    body = await request.body()
    envelope = None
    if request.headers.get("content-type", "").startswith("application/json"):
        try:
            envelope = json.loads(body)
        except (TypeError, ValueError):
            pass

    # Health polling carries no learner data and remains public. Every other
    # action must be tied to a valid SkillDARA login.
    is_health = isinstance(envelope, dict) and envelope.get("action") == "health"
    user = None
    if not is_health:
        authorization = request.headers.get("authorization", "")
        if not authorization.startswith("Bearer "):
            raise HTTPException(401, "Missing bearer token.")
        user_id = decode_access_token(authorization[7:])
        user = await run_in_threadpool(_verified_user, user_id, envelope)

    return await _forward(
        agent, agent_name, body, envelope, user,
        request.headers.get("content-type"), request.headers.get("accept"),
    )


def _verified_user(user_id: str, envelope):
    # Resolve every authenticated request, including free actions. This
    # rejects deleted accounts and supplies the trusted platform admin
    # flag that Job Agent authorization requires.
    user = auth_service.get_by_id(user_id)
    # Also refuses an account that still has to verify its email.
    ensure_verified(user)
    # Every agent works in English only: Tamil or any other script is
    # refused here, before an agent or a model sees it.
    if isinstance(envelope, dict) and contains_non_english(envelope.get("payload")):
        raise HTTPException(400, ENGLISH_ONLY_MESSAGE)
    return user


async def invoke_json(agent_name: str, action: str, payload: dict, user, caller: str | None = None) -> Response:
    """Call one agent action for an already-authenticated, verified user --
    the A2A hub and the readiness service use this, so they get exactly the
    browser path's routing, billing, signing and learner context."""
    agent = await run_in_threadpool(_resolve_agent, agent_name)
    envelope: dict = {"action": action, "payload": dict(payload or {})}
    if caller:
        envelope["caller"] = caller
    body = json.dumps(envelope).encode("utf-8")
    return await _forward(agent, agent_name, body, envelope, user, "application/json", "application/json")


def _signature_rejected(upstream: httpx.Response) -> bool:
    """The agent refused the gateway's signature (it never ran the request)."""
    if upstream.status_code != 401:
        return False
    try:
        data = upstream.json()
    except ValueError:
        return False
    return isinstance(data, dict) and data.get("code") == "invalid_service_signature"


def _prepare(agent_name: str, body: bytes, envelope, user, content_type: str | None, accept: str | None):
    """Everything before the agent call that reads the database: who pays,
    the balance check, the identity headers and the learner context. Runs in
    a worker thread (see _forward)."""
    user_id = user.id if user is not None else None
    action_name = envelope.get("action") if isinstance(envelope, dict) else None
    # The Job Agent's only multipart action is its deterministic resume
    # upload. Multipart bodies are forwarded byte-for-byte, so they are not
    # decoded into `envelope` above; identify this narrowly by the registered
    # agent plus media type instead of trusting a client-supplied billing
    # override header/query parameter.
    is_multipart = (content_type or "").startswith("multipart/form-data")
    is_job_resume_upload = agent_name == "job_agent" and is_multipart
    is_free_action = action_name in FREE_ACTIONS or is_job_resume_upload
    is_billable = bool(user_id) and not is_free_action
    # An assessment attempt is paid by whoever created the assessment, never
    # by the learner taking it.
    payer_id = user_id
    if is_billable and isinstance(envelope, dict):
        try:
            payer_id = proctoring_service.billing_payer(user_id, agent_name, envelope) or user_id
        except Exception:
            logger.warning("assessment payer not found: agent=%s action=%s", agent_name, action_name, exc_info=True)
            payer_id = user_id

    # The learner's college, from their membership (never from the browser):
    # it caps the college's calls per minute, goes to the agent in the signed
    # `learner` field, and is recorded on the charge so spend shows per college.
    # (Imported here: organizations -> readiness -> a2a imports this module.)
    from app.organizations import branding
    from app.organizations import service as org_service

    user_org = org_service.organization_of(user_id) if user_id else None
    if (user_org is not None and user_org.role == "member" and not is_free_action
            and not branding.agent_allowed(user_org.enabled_agents, agent_name)):
        raise HTTPException(403, "Your college has not turned this agent on. Ask your college if you need it.")
    if user_org is not None and not rate_limit.allow_org_call(user_org.id, user_org.calls_per_minute):
        raise HTTPException(429, "Your college is using SkillDARA very heavily right now. Please try again in a minute.")
    charge_org_id = user_org.id if user_org else None
    if is_billable and payer_id != user_id:
        payer_org = org_service.organization_of(payer_id)
        charge_org_id = payer_org.id if payer_org else None

    if is_billable:
        # Cheap pre-check only -- blocks starting a new request once a
        # balance has already run out. The real, accurate charge for this
        # specific request happens after the response comes back below.
        if payer_id != user_id:
            payer = auth_service.get_by_id(payer_id)
            if action_name == "start_interview" and (payer is None or payer.spendable_tokens <= 0):
                raise HTTPException(402, "This assessment cannot start right now: the organization's coins have run out. Please tell your trainer.")
        elif user.spendable_tokens <= 0:
            raise HTTPException(402, "Not enough coins. Please top up to continue.")

    headers: dict[str, str] = {}
    if content_type:
        headers["content-type"] = content_type
    if accept:
        headers["accept"] = accept
    if user_id:
        # Derived from the verified platform JWT, never from the JSON payload.
        headers["x-digidara-user-id"] = user_id
        headers["x-digidara-is-admin"] = "true" if user and user.is_admin else "false"
        balance_owner = auth_service.get_by_id(payer_id) if payer_id != user_id else user
        headers["x-digidara-token-balance"] = str(balance_owner.spendable_tokens) if balance_owner else "0"

    if isinstance(envelope, dict) and user_id:
        if envelope.get("action") in IDENTITY_ACTIONS:
            payload = envelope.get("payload") if isinstance(envelope.get("payload"), dict) else {}
            # Identity bridges receive only server-verified profile fields;
            # browser-supplied identity values are never forwarded. Agents
            # look the learner up by this email, so a summary can only ever
            # be the caller's own.
            payload.update({"user_id": user.id, "name": user.name, "email": user.email, "mobile": user.mobile or ""})
            envelope["payload"] = payload
        # An interview started for an assessment link runs with the admin's
        # settings (before the learner's own level fills in a difficulty).
        try:
            proctoring_service.apply_assessment(user_id, agent_name, envelope)
        except Exception:
            logger.warning("assessment settings not applied: agent=%s action=%s", agent_name, action_name, exc_info=True)
        _add_learner_context(agent_name, envelope, user_id, user_org.id if user_org else None)
        _add_proctoring_context(agent_name, envelope, user_id)
        if agent_name == "aptitude_agent":
            _add_aptitude_sources(envelope, user_id)
        body = json.dumps(envelope).encode("utf-8")
    return user_id, action_name, payer_id, charge_org_id, is_free_action, is_billable, is_multipart, headers, body


def _after_call(upstream: httpx.Response, agent_name: str, envelope, user_id, action_name, payer_id, is_free_action: bool, is_billable: bool,
                charge_org_id: str | None = None) -> None:
    """Charging and result recording once the agent has answered (database
    work, so in a worker thread like _prepare)."""
    if upstream.status_code >= 400:
        # The learner got an error, not an answer: never charge for it (the
        # flat fallback below used to bill every failed call too).
        if user_id and not is_free_action:
            logger.info("gateway: not charging failed call agent=%s action=%s status=%s", agent_name, action_name, upstream.status_code)
    elif is_billable:
        real_tokens = None
        header_value = upstream.headers.get("x-tokens-used")
        if header_value is not None:
            try:
                parsed = int(header_value)
                if parsed > 0:
                    real_tokens = parsed
            except ValueError:
                pass
        # Real usage when the agent reports it; otherwise the flat fallback
        # rate, so billing still works for agents not yet upgraded.
        auth_service.settle_tokens(payer_id, real_tokens if real_tokens is not None else TOKEN_COST_PER_CALL, agent_name,
                                   action_name if payer_id == user_id else f"assessment:{action_name or ''}"[:100],
                                   organization_id=charge_org_id)
    elif user_id:
        # For actions in FREE_ACTIONS that dynamically report token usage when free quota is exceeded
        header_value = upstream.headers.get("x-tokens-used")
        if header_value is not None:
            try:
                parsed = int(header_value)
                if parsed > 0:
                    auth_service.settle_tokens(user_id, parsed, agent_name, action_name or "", organization_id=charge_org_id)
            except ValueError:
                pass

    if (user_id and upstream.status_code < 400 and isinstance(envelope, dict)
            and action_name in proctoring_service.RESULT_ACTIONS.get(agent_name, ())):
        # Proctored sittings keep the interview's or viva's result, recorded here
        # (not reported by the browser).
        try:
            proctoring_service.after_agent_call(user_id, agent_name, action_name or "", envelope.get("payload"), upstream.json())
        except Exception:
            logger.warning("proctoring result not recorded: agent=%s action=%s", agent_name, action_name, exc_info=True)


def _report_failure(agent_name: str, action_name, status: int, upstream: httpx.Response | None = None, reason: str = "") -> None:
    """Tells monitoring about a call that failed. A 409 or 422 is often an everyday
    refusal, so it counts as a warning; the rest of the 4xx are learners' own
    (signed out, out of points, not found)."""
    if status < 500 and status not in {409, 422}:
        return
    if upstream is not None:
        try:
            answer = upstream.json()
            reason = next((str(answer[key]) for key in ("error", "detail", "message") if isinstance(answer, dict) and answer.get(key)), "")
        except ValueError:
            pass
    monitoring.record("agent", monitoring.ERROR if status >= 500 else monitoring.WARNING, reason or f"HTTP {status}",
                      agent=agent_name, action=str(action_name or ""), status=status)


async def _forward(agent, agent_name: str, body: bytes, envelope, user, content_type: str | None, accept: str | None) -> Response:
    prepared = await run_in_threadpool(_prepare, agent_name, body, envelope, user, content_type, accept)
    user_id, action_name, payer_id, charge_org_id, is_free_action, is_billable, is_multipart, headers, body = prepared

    # Aptitude batch creation and mock-interview question planning/final
    # evaluation can outlast ordinary agent calls. Keep their larger budgets
    # scoped to the actions that actually do this work.
    communication_long_actions = {
        "writing_chat_finish",
        "speaking_transcribe",
        "speaking_respond",
        "writing_respond",
        "pronunciation_submit",
    }
    timeout_seconds = (
        config.APTITUDE_CREATE_TEST_TIMEOUT_SECONDS
        if agent_name == "aptitude_agent" and action_name == "create_test"
        else config.MOCK_INTERVIEW_GENERATION_TIMEOUT_SECONDS
        if agent_name == "mock_interview_agent" and action_name in {"start_interview", "end_interview", "exit_interview"}
        # The submission upload is multipart (no decoded action), and a new viva attempt writes ten questions.
        else config.CAPSTONE_LONG_ACTION_TIMEOUT_SECONDS
        if agent_name == "capstone_project_agent" and (is_multipart or action_name == "start_viva_attempt")
        else config.CAPSTONE_LLM_ACTION_TIMEOUT_SECONDS
        if agent_name == "capstone_project_agent" and action_name in CAPSTONE_LLM_ACTIONS
        else config.COMMUNICATION_LONG_ACTION_TIMEOUT_SECONDS
        if agent_name == "communication_agent" and action_name in communication_long_actions
        else config.AGENT_CALL_TIMEOUT_SECONDS
    )
    # Sign last, over the final body and the exact identity headers set above,
    # so agents can trust x-digidara-user-id / x-digidara-is-admin.
    def signed() -> dict[str, str]:
        return {**headers, **sign_headers(
            agent.agent_name, "POST", agent.endpoint, body,
            headers.get("x-digidara-user-id"), headers.get("x-digidara-is-admin"),
        )}

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            upstream = await client.post(agent.endpoint, content=body, headers=signed())
            if _signature_rejected(upstream):
                # A signature is valid for 60 s from signing. When an agent is
                # saturated, a request can wait in its queue longer than that
                # and is refused before it runs -- so it is safe to send again
                # with a fresh signature (and a fresh nonce) once.
                logger.warning("gateway signature refused by %s (agent busy?); re-signing once: action=%s", agent_name, action_name)
                upstream = await client.post(agent.endpoint, content=body, headers=signed())
    except httpx.TimeoutException as exc:
        _report_failure(agent_name, action_name, 504, reason=f"Did not answer within {timeout_seconds} seconds")
        logger.exception("gateway call timed out: agent=%s action=%s endpoint=%s timeout_seconds=%s", agent_name, action_name, agent.endpoint, timeout_seconds)
        raise HTTPException(504, f"Agent {agent_name!r} did not complete {action_name!r} before the gateway timeout.") from exc
    except httpx.HTTPError as exc:
        _report_failure(agent_name, action_name, 502, reason="Agent could not be reached")
        logger.exception("gateway call failed: agent=%s endpoint=%s", agent_name, agent.endpoint)
        raise HTTPException(502, f"Registered agent {agent_name!r} could not be reached.") from exc

    _report_failure(agent_name, action_name, upstream.status_code, upstream)
    await run_in_threadpool(_after_call, upstream, agent_name, envelope, user_id, action_name, payer_id, is_free_action, is_billable,
                            charge_org_id)

    response_headers: dict[str, str] = {}
    if upstream_content_type := upstream.headers.get("content-type"):
        response_headers["content-type"] = upstream_content_type
    if disposition := upstream.headers.get("content-disposition"):
        response_headers["content-disposition"] = disposition
    return Response(content=upstream.content, status_code=upstream.status_code, headers=response_headers)
