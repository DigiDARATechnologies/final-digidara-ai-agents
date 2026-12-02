"""Organizations API: created by SkillDARA's platform admin; learners join
with a code; organization admins manage codes and members and see the
analytics and each learner's details (insights.py)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, field_validator

from app.english_only import require_english
from app.admin.routes import require_admin
from app.auth import service as auth_service
from app.auth.verified import get_verified_user_id
from app.learner import service as learner_service
from app.organizations import assistant, branding, classes, coins, insights, licences, reports, roster, service
from app.organizations.service import OrgError
from app.rate_limit import limiter
from app.readiness import service as readiness_service

router = APIRouter(prefix="/organizations", tags=["organizations"])


class CreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    kind: str = "college"


class PlatformCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    kind: str = "college"
    admin_name: str = Field(default="", max_length=255)
    admin_email: str = Field(min_length=3, max_length=255)
    member_limit: int = Field(default=1000, ge=0, le=100000)  # 0: unlimited
    # Coins given once to each admin, staff login and student (0: none).
    admin_coins: int = Field(default=0, ge=0, le=1_000_000)
    staff_coins: int = Field(default=0, ge=0, le=1_000_000)
    student_coins: int = Field(default=0, ge=0, le=1_000_000)


class PlatformUpdateIn(BaseModel):
    status: str | None = None  # None: keep
    name: str | None = Field(default=None, min_length=2, max_length=255)
    kind: str | None = None
    member_limit: int | None = Field(default=None, ge=0, le=100000)  # 0: unlimited
    admin_coins: int | None = Field(default=None, ge=0, le=1_000_000)
    staff_coins: int | None = Field(default=None, ge=0, le=1_000_000)
    student_coins: int | None = Field(default=None, ge=0, le=1_000_000)
    # Agent calls per minute for the whole organization; 0: the default.
    calls_per_minute: int | None = Field(default=None, ge=0, le=1_000_000)
    # The university this college is under; "" takes it out.
    parent_id: str | None = Field(default=None, max_length=32)


_COIN_FIELDS = {"admin_coins", "staff_coins", "student_coins"}


class JoinIn(BaseModel):
    join_code: str = Field(min_length=4, max_length=16)
    # Ignored: joining is consent to share (kept for older clients).
    share_progress: bool = True
    department: str | None = Field(default=None, max_length=120)
    year: str | None = Field(default=None, max_length=40)
    section: str | None = Field(default=None, max_length=40)


class CodeIn(BaseModel):
    label: str = Field(default="", max_length=120)
    department: str | None = Field(default=None, max_length=120)
    year: str | None = Field(default=None, max_length=40)
    section: str | None = Field(default=None, max_length=40)


class CodeUpdateIn(BaseModel):
    active: bool


class AssistantIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    filters: dict[str, str] = Field(default_factory=dict)


class OptionIn(BaseModel):
    kind: str
    value: str = Field(min_length=1, max_length=120)


class SharingIn(BaseModel):
    share: bool


class MemberIn(BaseModel):
    name: str = Field(default="", max_length=255)
    email: str = Field(min_length=3, max_length=255)
    external_id: str | None = Field(default=None, max_length=64)


class MembersIn(BaseModel):
    members: list[MemberIn] = Field(min_length=1, max_length=service.MAX_BULK)


class MemberUpdateIn(BaseModel):
    role: str | None = None
    external_id: str | None = None
    department: str | None = Field(default=None, max_length=120)
    year: str | None = Field(default=None, max_length=40)
    section: str | None = Field(default=None, max_length=40)


class LevelIn(BaseModel):
    level: str


class StaffIn(BaseModel):
    name: str = Field(default="", max_length=255)
    email: str = Field(min_length=3, max_length=255)
    department: str = Field(default="", max_length=120)
    degree: str = Field(default="", max_length=80)
    year: str = Field(default="", max_length=40)
    section: str = Field(default="", max_length=40)
    class_head: bool = False


class StaffDetailsIn(BaseModel):
    department: str = Field(default="", max_length=120)
    degree: str = Field(default="", max_length=80)
    year: str = Field(default="", max_length=40)
    section: str = Field(default="", max_length=40)
    class_head: bool = False


class DecisionIn(BaseModel):
    approve: bool


class AssignStaffIn(BaseModel):
    staff_member_id: str | None = None


def _run(fn, *args):
    try:
        return fn(*args)
    except (OrgError, licences.LicenceError) as exc:
        raise HTTPException(exc.status_code, exc.message) from exc


# --- seat licences (organizations/licences.py) ------------------------------

class LicenceQuoteIn(BaseModel):
    seats: int = Field(ge=1, le=100_000)
    months: int


class LicenceOrderIn(LicenceQuoteIn):
    gstin: str | None = None

    @field_validator("gstin")
    @classmethod
    def _valid_gstin(cls, value):
        from app.billing.routes import normalize_gstin

        return normalize_gstin(value)


class LicenceRecordIn(BaseModel):
    seats: int = Field(ge=1, le=100_000)
    months: int
    reference: str = Field(min_length=2, max_length=120)
    # Paise per seat before GST; None: the college's price.
    seat_price: int | None = Field(default=None, ge=0, le=100_000_000)


class LicencePricesIn(BaseModel):
    # Paise per seat before GST; 0 or None: the price list.
    price_6m: int | None = Field(default=None, ge=0, le=100_000_000)
    price_12m: int | None = Field(default=None, ge=0, le=100_000_000)
    coins_per_seat: int | None = Field(default=None, ge=0, le=1_000_000)


# --- the college's address, look and ways in (organizations/branding.py) ------

class BrandingIn(BaseModel):
    """Only the fields sent are changed."""
    slug: str | None = Field(default=None, max_length=40)
    brand_color: str | None = Field(default=None, max_length=7)
    font_family: str | None = Field(default=None, max_length=20)
    welcome_text: str | None = Field(default=None, max_length=200)
    # A data URL (JPEG/PNG/WebP, under 200 KB); "" removes the logo.
    logo: str | None = Field(default=None, max_length=300_000)
    email_domains: list[str] | None = Field(default=None, max_length=10)
    enabled_agents: list[str] | None = None
    # branding.clean_accessibility checks it; {} or null clears it.
    accessibility: dict | None = None


class SlugIn(BaseModel):
    slug: str = Field(min_length=3, max_length=40)


@router.get("/public/{slug}")
def public_college_page(slug: str) -> dict:
    """Anyone: the college's login page (name, logo, colour, welcome line)."""
    return _run(branding.public_page, slug)


@router.get("/public/{slug}/logo")
def public_college_logo(slug: str) -> Response:
    found = branding.public_logo(slug)
    if found is None:
        raise HTTPException(404, "No logo.")
    data, media_type = found
    return Response(data, media_type=media_type, headers={"Cache-Control": "public, max-age=300"})


@router.get("/offer/{slug}")
def college_offer(slug: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Signed in on a college's page: join with the college email, or a code?"""
    return _run(branding.offer, user_id, slug)


@router.post("/join-by-email")
@limiter.limit("10/minute")
def join_by_email(req: SlugIn, request: Request, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(branding.join_by_email, user_id, req.slug)


@router.get("/{org_id}/branding")
def get_branding(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(branding.get, user_id, org_id)


@router.put("/{org_id}/branding")
def update_branding(org_id: str, req: BrandingIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Owner or admin (or the platform admin): address, colour, welcome line, logo, email domains, agents."""
    return _run(branding.update, user_id, org_id, req.model_dump(exclude_unset=True))


# --- reports, university view, export (organizations/reports.py) -------------

@router.get("/{org_id}/report")
def college_report(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    """The management report: readiness by department and year, needs, use, licence."""
    return _run(reports.report, user_id, org_id)


@router.get("/{org_id}/report.pdf")
def college_report_pdf(org_id: str, user_id: str = Depends(get_verified_user_id)) -> Response:
    data, filename = _run(reports.report_pdf, user_id, org_id)
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "private, no-store"})


@router.get("/{org_id}/colleges")
def university_colleges(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    """A university's colleges, in totals only (its owner or admins)."""
    return _run(reports.colleges, user_id, org_id)


@router.get("/{org_id}/export")
@limiter.limit("5/hour")
def college_export(org_id: str, request: Request, user_id: str = Depends(get_verified_user_id)) -> Response:
    """Everything the college holds, as a zip (owner or admins); written to the access log."""
    data, filename = _run(reports.export_zip, user_id, org_id)
    return Response(data, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "private, no-store"})


@router.get("/{org_id}/licence")
def college_licence(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    """The college's seat licence, seats used and prices (owner, admins, staff)."""
    return _run(licences.for_college, user_id, org_id)


@router.post("/{org_id}/licence/quote")
def licence_quote(org_id: str, req: LicenceQuoteIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(licences.quote_for_college, user_id, org_id, req.seats, req.months)


@router.post("/{org_id}/licence/order", status_code=201)
@limiter.limit("10/minute")
def licence_order(org_id: str, req: LicenceOrderIn, request: Request, user_id: str = Depends(get_verified_user_id)) -> dict:
    """A Razorpay order for seats; confirmed by /billing/verify or the webhook."""
    return _run(licences.order_for_college, user_id, org_id, req.seats, req.months, req.gstin)


@router.get("/platform/{org_id}/licence")
def platform_licence(org_id: str, _admin: str = Depends(require_admin)) -> dict:
    return _run(licences.for_platform, org_id)


@router.post("/platform/{org_id}/licences", status_code=201)
def platform_record_licence(org_id: str, req: LicenceRecordIn, admin_id: str = Depends(require_admin)) -> dict:
    """Platform admin: a licence paid by bank transfer, with its reference."""
    return _run(licences.record_offline, org_id, req.seats, req.months, req.reference, admin_id, req.seat_price)


@router.put("/platform/{org_id}/licence-prices")
def platform_licence_prices(org_id: str, req: LicencePricesIn, _admin: str = Depends(require_admin)) -> dict:
    """Platform admin: a negotiated seat price for one college."""
    return _run(licences.set_prices, org_id, req.price_6m, req.price_12m, req.coins_per_seat)


def _filters(department: str | None, year: str | None, section: str | None, code_id: str | None, band: str | None,
             agent: str | None, level: str | None, status: str | None, search: str | None, staff: str | None = None) -> dict:
    return {k: v for k, v in {
        "department": department, "year": year, "section": section, "code_id": code_id, "band": band,
        "agent": agent, "level": level, "status": status, "search": search, "staff": staff,
    }.items() if v}


@router.post("", status_code=201)
def create_organization(req: CreateIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    raise HTTPException(403, "Organizations are set up by SkillDARA. Contact us to register yours.")


@router.post("/platform", status_code=201)
def platform_create_organization(req: PlatformCreateIn, admin_id: str = Depends(require_admin)) -> dict:
    """Platform admin only: an organization with its first admin login."""
    return _run(service.create_for_platform, req.name, req.kind, req.admin_name, req.admin_email, req.member_limit, admin_id,
                req.model_dump(include=_COIN_FIELDS))


@router.patch("/platform/{org_id}")
def platform_update_organization(org_id: str, req: PlatformUpdateIn, _admin: str = Depends(require_admin)) -> dict:
    return _run(service.set_status, org_id, req.status, req.member_limit, req.model_dump(include=_COIN_FIELDS),
                req.name, req.kind, req.calls_per_minute, req.parent_id)


@router.delete("/platform/{org_id}")
def platform_delete_organization(org_id: str, _admin: str = Depends(require_admin)) -> dict:
    """Platform admin: remove an organization. Its members are released (free
    to join another); their accounts, coins and every attempt stay."""
    return _run(service.delete_for_platform, org_id)


@router.post("/platform/{org_id}/coins")
def platform_give_coins(org_id: str, _admin: str = Depends(require_admin)) -> dict:
    """Platform admin: give the organization's coins to everyone already in
    it who has not had them yet (each person once per role)."""
    return coins.grant_current_members(org_id)


@router.get("/me")
def my_organization(user_id: str = Depends(get_verified_user_id)) -> dict:
    return {"membership": service.my_organization(user_id)}


@router.get("/me/access-log")
def my_access_log(user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    """Who in my organization opened my details or chats."""
    return insights.my_access_log(user_id)


@router.get("/join-code/{code}")
@limiter.limit("20/minute")
def preview_join_code(code: str, request: Request, user_id: str = Depends(get_verified_user_id)) -> dict:
    if not 4 <= len(code) <= 16:
        raise HTTPException(404, "No organization has that join code.")
    return _run(classes.preview, code)


@router.post("/join")
@limiter.limit("10/minute")
def join_organization(req: JoinIn, request: Request, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Joins at once for a learner on the organization's student list;
    anyone else gets a request that staff approve ({"pending": ...})."""
    membership = _run(service.join, user_id, req.join_code, True, req.department, req.year, req.section)
    if membership is None:
        return {"membership": None, "pending": roster.pending_for(user_id)}
    return membership


@router.get("/me/request")
def my_join_request(user_id: str = Depends(get_verified_user_id)) -> dict:
    return {"pending": roster.pending_for(user_id)}


@router.delete("/me/request", status_code=204)
def cancel_join_request(user_id: str = Depends(get_verified_user_id)) -> Response:
    roster.cancel_request(user_id)
    return Response(status_code=204)


@router.put("/me/sharing")
def set_sharing(req: SharingIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(service.set_sharing, user_id, req.share)


@router.delete("/me", status_code=204)
def leave_organization(user_id: str = Depends(get_verified_user_id)) -> Response:
    _run(service.leave, user_id)
    return Response(status_code=204)


@router.get("/all")
def all_organizations(_admin: str = Depends(require_admin)) -> list[dict]:
    """Platform admin only."""
    return service.list_all()


@router.get("/{org_id}/summary")
def organization_summary(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(service.summary, user_id, org_id)


@router.get("/{org_id}/analytics")
def organization_analytics(
    org_id: str, department: str | None = None, year: str | None = None, section: str | None = None,
    code_id: str | None = None, band: str | None = None, agent: str | None = None, level: str | None = None,
    status: str | None = None, search: str | None = Query(default=None, max_length=120),
    staff: str | None = Query(default=None, max_length=64), user_id: str = Depends(get_verified_user_id),
) -> dict:
    return _run(insights.analytics, user_id, org_id,
                _filters(department, year, section, code_id, band, agent, level, status, search, staff))


@router.get("/{org_id}/members")
def organization_members(
    org_id: str, department: str | None = None, year: str | None = None, section: str | None = None,
    code_id: str | None = None, band: str | None = None, agent: str | None = None, level: str | None = None,
    status: str | None = None, search: str | None = Query(default=None, max_length=120),
    staff: str | None = Query(default=None, max_length=64), user_id: str = Depends(get_verified_user_id),
) -> list[dict]:
    rows = _run(service.members, user_id, org_id)
    filters = _filters(department, year, section, code_id, band, agent, level, status, search, staff)
    return insights.filter_members(rows, filters) if filters else rows


@router.get("/{org_id}/members/{member_id}/detail")
def member_detail(org_id: str, member_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(insights.member_detail, user_id, org_id, member_id)


@router.get("/{org_id}/members/{member_id}/conversations/{conversation_id}")
def member_conversation(org_id: str, member_id: str, conversation_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(insights.member_conversation, user_id, org_id, member_id, conversation_id)


@router.get("/{org_id}/access-log")
def organization_access_log(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(insights.access_log, user_id, org_id)


@router.post("/{org_id}/assistant")
@limiter.limit("20/minute")
async def ask_assistant(org_id: str, req: AssistantIn, request: Request, user_id: str = Depends(get_verified_user_id)) -> dict:
    """The organization assistant (see assistant.py)."""
    require_english(req.message)
    filters = {k: str(v)[:120] for k, v in req.filters.items() if k in insights.FILTER_FIELDS + ("code_id", "band", "status")}
    try:
        return await assistant.ask(user_id, org_id, req.message, filters)
    except assistant.AssistantError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc
    except OrgError as exc:
        raise HTTPException(exc.status_code, exc.message) from exc


@router.get("/{org_id}/assistant/history")
def assistant_history(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(assistant.history, user_id, org_id)


@router.delete("/{org_id}/assistant/history", status_code=204)
def clear_assistant(org_id: str, user_id: str = Depends(get_verified_user_id)) -> Response:
    _run(assistant.clear, user_id, org_id)
    return Response(status_code=204)


@router.get("/{org_id}/codes")
def list_codes(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(classes.list_codes, user_id, org_id)


@router.post("/{org_id}/codes", status_code=201)
def create_code(org_id: str, req: CodeIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(classes.create_code, user_id, org_id, req.label, req.department, req.year, req.section)


@router.patch("/{org_id}/codes/{code_id}")
def update_code(org_id: str, code_id: str, req: CodeUpdateIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(classes.set_code_active, user_id, org_id, code_id, req.active)


@router.get("/{org_id}/options")
def list_options(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(classes.options, user_id, org_id)


@router.post("/{org_id}/options")
def add_option(org_id: str, req: OptionIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(classes.add_option, user_id, org_id, req.kind, req.value)


@router.post("/{org_id}/members")
def add_members(org_id: str, req: MembersIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    rows = [member.model_dump() for member in req.members]
    return {"results": _run(service.add_members, user_id, org_id, rows)}


@router.patch("/{org_id}/members/{member_id}", status_code=204)
def update_member(org_id: str, member_id: str, req: MemberUpdateIn, user_id: str = Depends(get_verified_user_id)) -> Response:
    class_fields = {k: v for k, v in req.model_dump(include={"department", "year", "section"}).items() if k in req.model_fields_set}
    _run(service.update_member, user_id, org_id, member_id, req.role, req.external_id, class_fields)
    return Response(status_code=204)


@router.delete("/{org_id}/members/{member_id}", status_code=204)
def remove_member(org_id: str, member_id: str, user_id: str = Depends(get_verified_user_id)) -> Response:
    _run(service.remove_member, user_id, org_id, member_id)
    return Response(status_code=204)


@router.put("/{org_id}/members/{member_id}/levels/{agent_name}")
def set_member_level(org_id: str, member_id: str, agent_name: str, req: LevelIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    member_user_id = _run(service.shared_member_user_id, user_id, org_id, member_id)
    try:
        return learner_service.set_level(member_user_id, agent_name, req.level, "organization")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@router.post("/{org_id}/members/{member_id}/readiness")
async def refresh_member_readiness(org_id: str, member_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Recompute one shared member's readiness (asks every agent over A2A)."""
    member_user_id = _run(service.shared_member_user_id, user_id, org_id, member_id)
    member = auth_service.get_by_id(member_user_id)
    if member is None:
        raise HTTPException(404, "This member's account no longer exists.")
    return await readiness_service.get(member, refresh=True)


@router.post("/{org_id}/join-code")
def rotate_join_code(org_id: str, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(service.rotate_join_code, user_id, org_id)


# --- staff logins (owner or admin) -------------------------------------------

@router.put("/{org_id}/members/{member_id}/staff")
def assign_staff(org_id: str, member_id: str, req: AssignStaffIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Owner or admin: put a student under a staff member (null: under none)."""
    return _run(service.assign_staff, user_id, org_id, member_id, req.staff_member_id)


@router.get("/{org_id}/staff")
def list_staff(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(service.list_staff, user_id, org_id)


@router.put("/{org_id}/staff/{member_id}")
def update_staff(org_id: str, member_id: str, req: StaffDetailsIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Owner or admin: change a staff login's department, degree, year, section, class head."""
    return _run(service.update_staff, user_id, org_id, member_id, req.model_dump())


@router.post("/{org_id}/staff", status_code=201)
def add_staff(org_id: str, req: StaffIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    return _run(service.add_staff, user_id, org_id, req.name, req.email,
                {"department": req.department, "degree": req.degree, "year": req.year, "section": req.section,
                 "class_head": req.class_head})


# --- student list and join requests (staff) -----------------------------------

@router.post("/{org_id}/roster/upload")
@limiter.limit("20/minute")
async def upload_roster(org_id: str, request: Request, file: UploadFile = File(...), user_id: str = Depends(get_verified_user_id)) -> dict:
    """An Excel (.xlsx) or CSV file with name, mobile and email columns."""
    _run(service.require_admin, user_id, org_id)
    data = await file.read(roster.MAX_UPLOAD_BYTES + 1)
    rows = _run(roster.parse_upload, file.filename or "", data)
    return _run(roster.upload, user_id, org_id, rows)


class RosterEntryIn(BaseModel):
    """One student added by hand: email required, name and mobile optional."""
    email: str = Field(max_length=255)
    name: str = Field(default="", max_length=255)
    mobile: str = Field(default="", max_length=32)


@router.post("/{org_id}/roster", status_code=201)
@limiter.limit("60/minute")
def add_roster_entry(org_id: str, request: Request, body: RosterEntryIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Staff, admins or the owner add one student to their list."""
    return _run(roster.add_one, user_id, org_id, body.name, body.email, body.mobile)


@router.get("/{org_id}/roster/template")
def roster_template(org_id: str, user_id: str = Depends(get_verified_user_id)) -> Response:
    """An example Excel file to fill in: Name, Mobile, Email."""
    _run(service.require_admin, user_id, org_id)
    return Response(roster.template_xlsx(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": 'attachment; filename="skilldara-student-list-template.xlsx"'})


@router.get("/{org_id}/roster")
def list_roster(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(roster.entries, user_id, org_id)


class RosterEditIn(BaseModel):
    """Only the fields sent change."""
    email: str | None = Field(default=None, max_length=255)
    name: str | None = Field(default=None, max_length=255)
    mobile: str | None = Field(default=None, max_length=32)


@router.patch("/{org_id}/roster/{entry_id}")
def edit_roster_entry(org_id: str, entry_id: str, body: RosterEditIn, user_id: str = Depends(get_verified_user_id)) -> dict:
    """Staff, admins or the owner correct a student on the list."""
    return _run(roster.edit_entry, user_id, org_id, entry_id, body.model_dump(exclude_unset=True))


@router.delete("/{org_id}/roster/{entry_id}", status_code=204)
def remove_roster_entry(org_id: str, entry_id: str, user_id: str = Depends(get_verified_user_id)) -> Response:
    _run(roster.remove_entry, user_id, org_id, entry_id)
    return Response(status_code=204)


@router.get("/{org_id}/requests")
def list_requests(org_id: str, user_id: str = Depends(get_verified_user_id)) -> list[dict]:
    return _run(roster.requests, user_id, org_id)


@router.post("/{org_id}/requests/{request_id}", status_code=204)
def decide_request(org_id: str, request_id: str, req: DecisionIn, user_id: str = Depends(get_verified_user_id)) -> Response:
    _run(roster.decide, user_id, org_id, request_id, req.approve)
    return Response(status_code=204)
