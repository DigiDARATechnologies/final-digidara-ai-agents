"""Per-user rate limiting (slowapi) for the orchestrator's chat routes.

Keys by the caller's verified user id when a valid bearer token is present,
falling back to per-IP only for the brief window before slowapi's own check
runs — every route that uses `limiter` also requires
Depends(get_current_user_id), so a request with no/invalid token is
rejected with 401 by that dependency rather than ever being counted here.
"""
from __future__ import annotations

import logging
import os

from fastapi import Request
from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.auth.security import decode_access_token

logger = logging.getLogger("orchestrator.rate_limit")


def _rate_limit_key(request: Request) -> str:
    authorization = request.headers.get("authorization", "")
    if authorization.startswith("Bearer "):
        try:
            return decode_access_token(authorization[7:])
        except Exception:
            pass
    return get_remote_address(request)


# Shared by every gunicorn worker when RATE_LIMIT_STORAGE_URI points at Redis
# (docker-compose sets it); per-process memory otherwise, where 4 workers made
# every limit effectively 4x. If Redis is unreachable the limits fall back to
# per-process memory instead of failing the request.
RATE_LIMIT_STORAGE_URI = os.environ.get("RATE_LIMIT_STORAGE_URI", "memory://").strip() or "memory://"

limiter = Limiter(
    key_func=_rate_limit_key,
    storage_uri=RATE_LIMIT_STORAGE_URI,
    in_memory_fallback_enabled=not RATE_LIMIT_STORAGE_URI.startswith("memory://"),
    key_prefix="digidara",
)


# Agent calls per minute for one organization's people together, unless the
# platform admin set the organization's own number. High on purpose: it only
# stops one college's burst (an exam hall all starting at once) from taking
# every agent worker away from the other colleges.
ORG_CALLS_PER_MINUTE = int(os.environ.get("ORG_CALLS_PER_MINUTE", "1200"))


def allow_org_call(org_id: str, calls_per_minute: int = 0) -> bool:
    """Count one agent call against an organization; False once it has used
    its calls for this minute. A counter store outage never blocks a call."""
    limit = calls_per_minute if calls_per_minute > 0 else ORG_CALLS_PER_MINUTE
    try:
        return limiter.limiter.hit(parse(f"{limit}/minute"), "org", org_id)
    except Exception:  # noqa: BLE001 - never turn a Redis outage into failed agent calls
        logger.warning("organization rate limit unavailable", exc_info=True)
        return True


def allow_account_attempt(scope: str, account: str, limit: str) -> bool:
    """Count one attempt against `account` (an email) and say whether it is
    still within `limit`, e.g. "5/minute".

    Sign-in and sign-up have no bearer token, so `limiter` can only count them
    per IP address -- and a whole college shares one. This per-account count
    keeps password guessing on any single account slow while the per-IP limit
    stays loose. If the counter store is unreachable the attempt is allowed:
    the per-IP limit (which has its own in-memory fallback) still applies."""
    try:
        return limiter.limiter.hit(parse(limit), "account", scope, account.strip().lower())
    except Exception:  # noqa: BLE001 - never turn a Redis outage into failed logins
        logger.warning("account rate limit unavailable for %s", scope, exc_info=True)
        return True
