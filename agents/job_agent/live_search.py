"""Live jobs for a chat search the portal has nothing for.

When a learner searches a role (and place) and no active portal job matches,
the chat asks the job APIs (Adzuna, then JSearch, then PR Labs -- whichever
are configured) for that one role and place, right then. The openings found
are saved as ordinary active portal jobs (same cleaning as a scheduled fetch,
service._clean_job), so the normal matching shows them and every later
learner finds them too.

Guard rails: each call counts against the provider's free plan
(free_plan.reserve_call) and is refused, never waited for, when a window is
full; the same role and place is fetched at most once every LIVE_COOLDOWN
seconds per worker; a provider failure just moves on to the next one.
"""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta

import mysql.connector

from . import free_plan
from .db import get_db
from .providers import adzuna, jsearch, prlabs
from .service import _clean_job

logger = logging.getLogger(__name__)

LIVE_COOLDOWN = 6 * 3600
RESULTS_PER_CALL = 10
_recent: dict[str, float] = {}


def _no_wait(_seconds):
    """A chat reply never waits for a free-plan window to open."""
    raise free_plan.FreePlanLimitReached("Free plan window is full; not waiting during a chat.")


def _guard(provider):
    return lambda: free_plan.reserve_call(provider, sleep=_no_wait)


def _providers(role: str, place: str):
    """(name, fetch) for each configured provider, cheapest first."""
    found = []
    if adzuna.is_configured():
        found.append(("adzuna", lambda: adzuna.fetch_and_normalize(role, place, results_per_page=RESULTS_PER_CALL,
                                                                    max_days_old=30, before_request=_guard("adzuna"))))
    if jsearch.is_configured():
        found.append(("jsearch", lambda: jsearch.fetch_and_normalize(f"{role} in {place}", before_request=_guard("jsearch"))))
    if prlabs.is_configured():
        found.append(("prlabs", lambda: prlabs.fetch_and_normalize(role, place, results_wanted=RESULTS_PER_CALL,
                                                                    before_request=_guard("prlabs"))))
    return found


def _store(jobs: list[dict]) -> int:
    """Saves the openings as active portal jobs; returns how many are new."""
    db = get_db()
    cursor = db.cursor()
    stored = 0
    try:
        for raw in jobs:
            job = _clean_job(raw)
            if not job:
                continue
            published = job.get("published_at")
            expires_at = job.get("expires_at") or (
                (published + timedelta(days=30)) if isinstance(published, datetime) else datetime.utcnow() + timedelta(days=30))
            try:
                cursor.execute(
                    """INSERT INTO jobs (external_id,title,company,location,work_mode,employment_type,department,category,
                       location_district,location_region,location_type,experience_min,experience_max,salary_text,
                       description,skills,apply_url,source_url,published_at,expires_at,content_hash,status)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'active')""",
                    (job["external_id"], job["title"], job["company"], job.get("location"), job.get("work_mode"),
                     job.get("employment_type"), job.get("department"), job.get("category"), job.get("location_district"),
                     job.get("location_region"), job.get("location_type"), job.get("experience_min"),
                     job.get("experience_max"), job.get("salary_text"), job.get("description"), job["skills"],
                     job["apply_url"], job.get("source_url"), published, expires_at, job["content_hash"]),
                )
                stored += 1
            except mysql.connector.IntegrityError:
                continue  # already in the portal
        db.commit()
        return stored
    finally:
        cursor.close()
        db.close()


def fetch_live(role: str, place: str | None) -> dict:
    """Asks the job APIs for `role` in `place` and saves what they find.

    Returns {"provider", "stored", "fetched"}; provider is None when nothing
    was asked (cooldown, nothing configured) or every provider failed."""
    role = " ".join((role or "").split())[:80]
    place = " ".join((place or "").split())[:80] or "India"
    if len(role) < 2:
        return {"provider": None, "stored": 0, "fetched": 0}
    key = f"{role.lower()}|{place.lower()}"
    now = time.monotonic()
    if now - _recent.get(key, -LIVE_COOLDOWN) < LIVE_COOLDOWN:
        return {"provider": None, "stored": 0, "fetched": 0}
    _recent[key] = now
    for name, fetch in _providers(role, place):
        try:
            jobs = fetch() or []
        except free_plan.FreePlanLimitReached:
            continue
        except Exception:  # noqa: BLE001 - one provider failing must not end the chat reply
            logger.warning("Live job search via %s failed for %r in %r", name, role, place, exc_info=True)
            continue
        if not jobs:
            continue
        stored = _store(jobs)
        logger.info("Live job search via %s for %r in %r: %d found, %d new", name, role, place, len(jobs), stored)
        return {"provider": name, "stored": stored, "fetched": len(jobs)}
    return {"provider": None, "stored": 0, "fetched": 0}
