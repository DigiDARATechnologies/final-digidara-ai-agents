"""Hiring partner API.

Public:   POST /hiring/requests (a company asks to collaborate), POST /hiring/login.
Partner:  /hiring/me, /hiring/talent, /hiring/talent/{id}, shortlist and
          interview requests -- with a partner session (hiring/security.py).
Learner:  /hiring/visibility -- a learner hides from or shows to partners.
Admin:    /hiring/admin/* -- SkillDARA's team reviews requests and manages partners.
"""
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.admin.routes import require_admin
from app.auth.security import get_current_user_id
from app.hiring import security, service
from app.rate_limit import allow_account_attempt, limiter

router = APIRouter(prefix="/hiring", tags=["hiring"])


def _err(exc: service.HiringError) -> HTTPException:
    return HTTPException(exc.status_code, exc.message)


# ── Public ───────────────────────────────────────────────────────────────────

@router.get("/config")
def config() -> dict:
    return {"min_readiness": service.MIN_READINESS, "company_sizes": list(service.COMPANY_SIZES),
            "employment_types": [{"key": k, "label": v} for k, v in service.EMPLOYMENT_TYPES.items()]}


@router.post("/requests", status_code=201)
@limiter.limit("5/hour")
async def submit_request(request: Request, data: dict = Body(...)) -> dict:
    # A filled hidden field is a bot: answer as if accepted, keep nothing.
    if str(data.get("nickname") or "").strip():
        return {"id": "", "status": "pending"}
    try:
        return await run_in_threadpool(service.submit_request, data)
    except service.HiringError as exc:
        raise _err(exc) from exc


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


@router.post("/login")
@limiter.limit("60/minute")
def login(req: LoginIn, request: Request) -> dict:
    if not allow_account_attempt("hiring-login", req.username, "5/minute"):
        raise HTTPException(429, "Too many attempts. Please wait a minute and try again.")
    try:
        partner = service.authenticate(req.username, req.password)
    except service.HiringError as exc:
        raise _err(exc) from exc
    return {"access_token": security.create_token(partner.id, int(partner.session_version or 0)),
            "partner": service._partner_dict(partner)}


# ── Partner ──────────────────────────────────────────────────────────────────

@router.get("/me")
def me(partner_id: str = Depends(security.current_partner_id)) -> dict:
    try:
        return {**service.get_partner(partner_id), "min_readiness": service.MIN_READINESS}
    except service.HiringError as exc:
        raise _err(exc) from exc


class PasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


@router.post("/me/password")
@limiter.limit("5/minute")
def change_password(req: PasswordIn, request: Request, partner_id: str = Depends(security.current_partner_id)) -> dict:
    try:
        result = service.change_password(partner_id, req.current_password, req.new_password)
    except service.HiringError as exc:
        raise _err(exc) from exc
    # The old token is revoked by the version bump; this one keeps the partner signed in.
    return {"access_token": security.create_token(partner_id, result["session_version"])}


@router.get("/talent")
async def talent(q: str = Query("", max_length=100), role: str = Query("", max_length=200),
                 college: str = Query("", max_length=200), skill: str = Query("", max_length=60),
                 min_score: float | None = Query(None, ge=0, le=100), sort: str = Query("score"),
                 shortlisted: bool = False, page: int = Query(1, ge=1), limit: int = Query(24, ge=1, le=60),
                 partner_id: str = Depends(security.current_partner_id)) -> dict:
    return await run_in_threadpool(service.talent, partner_id, q, role, college, skill, min_score,
                                   sort if sort in service.SORTS else "score", shortlisted, page, limit)


@router.get("/talent/{user_id}")
async def student(user_id: str, partner_id: str = Depends(security.current_partner_id)) -> dict:
    try:
        return await run_in_threadpool(service.student, partner_id, user_id)
    except service.HiringError as exc:
        raise _err(exc) from exc


@router.put("/talent/{user_id}/shortlist")
def shortlist(user_id: str, partner_id: str = Depends(security.current_partner_id)) -> dict:
    try:
        return service.set_shortlisted(partner_id, user_id, True)
    except service.HiringError as exc:
        raise _err(exc) from exc


@router.delete("/talent/{user_id}/shortlist")
def unshortlist(user_id: str, partner_id: str = Depends(security.current_partner_id)) -> dict:
    return service.set_shortlisted(partner_id, user_id, False)


class InterestIn(BaseModel):
    role: str = Field(default="", max_length=200)
    message: str = Field(default="", max_length=2000)


@router.post("/talent/{user_id}/interview", status_code=201)
@limiter.limit("30/hour")
async def interview(user_id: str, req: InterestIn, request: Request,
                    partner_id: str = Depends(security.current_partner_id)) -> dict:
    try:
        return await run_in_threadpool(service.request_interview, partner_id, user_id, req.role, req.message)
    except service.HiringError as exc:
        raise _err(exc) from exc


# ── Learner ──────────────────────────────────────────────────────────────────

@router.get("/visibility")
def get_visibility(user_id: str = Depends(get_current_user_id)) -> dict:
    return service.visibility(user_id)


class VisibilityIn(BaseModel):
    hidden: bool


@router.put("/visibility")
def put_visibility(req: VisibilityIn, user_id: str = Depends(get_current_user_id)) -> dict:
    return service.set_hidden(user_id, req.hidden)


# ── Admin ────────────────────────────────────────────────────────────────────

@router.get("/admin/requests")
def admin_requests(status: str | None = None, _: str = Depends(require_admin)) -> dict:
    return service.list_requests(status)


class ApproveIn(BaseModel):
    username: str = Field(default="", max_length=64)


@router.post("/admin/requests/{request_id}/approve")
def admin_approve(request_id: str, req: ApproveIn, admin_id: str = Depends(require_admin)) -> dict:
    try:
        return service.approve(request_id, admin_id, req.username)
    except service.HiringError as exc:
        raise _err(exc) from exc


class RejectIn(BaseModel):
    note: str = Field(default="", max_length=1000)


@router.post("/admin/requests/{request_id}/reject")
def admin_reject(request_id: str, req: RejectIn, admin_id: str = Depends(require_admin)) -> dict:
    try:
        return service.reject(request_id, admin_id, req.note)
    except service.HiringError as exc:
        raise _err(exc) from exc


@router.get("/admin/partners")
def admin_partners(_: str = Depends(require_admin)) -> dict:
    return service.list_partners()


@router.post("/admin/partners/{partner_id}/reset-password")
def admin_reset_password(partner_id: str, _: str = Depends(require_admin)) -> dict:
    try:
        return service.reset_password(partner_id)
    except service.HiringError as exc:
        raise _err(exc) from exc


class StatusIn(BaseModel):
    active: bool


@router.put("/admin/partners/{partner_id}/status")
def admin_status(partner_id: str, req: StatusIn, _: str = Depends(require_admin)) -> dict:
    try:
        return service.set_status(partner_id, req.active)
    except service.HiringError as exc:
        raise _err(exc) from exc
