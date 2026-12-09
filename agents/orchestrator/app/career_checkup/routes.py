"""Career Health Checkup API.

Public (no account): /career-checkup/config, /submit, /r/{ref} and its PDF (with the
report's own view token). Admin (platform admins only): /career-checkup/admin/*,
used by the /ai-dashboard page.
"""
import io
import zipfile
from datetime import datetime

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.admin.routes import require_admin
from app.career_checkup import service
from app.rate_limit import limiter

router = APIRouter(prefix="/career-checkup", tags=["career-checkup"])


def _err(exc: service.CheckupError) -> HTTPException:
    return HTTPException(exc.status, exc.message)


def _pdf_response(pdf: bytes, filename: str) -> Response:
    return Response(content=pdf, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"})


@router.get("/config")
def config() -> dict:
    return service.public_config()


@router.post("/submit")
@limiter.limit("10/hour")
async def submit(request: Request, data: dict = Body(...)) -> dict:
    try:
        return await run_in_threadpool(service.submit, data)
    except service.CheckupError as exc:
        raise _err(exc) from exc


@router.get("/r/{ref}")
@limiter.limit("60/minute")
def get_report(ref: str, request: Request, t: str = Query("")) -> dict:
    try:
        return service.public_get(ref, t)[0]
    except service.CheckupError as exc:
        raise _err(exc) from exc


@router.get("/r/{ref}/pdf")
@limiter.limit("20/minute")
async def report_pdf(ref: str, request: Request, t: str = Query("")) -> Response:
    try:
        _, row = service.public_get(ref, t)
    except service.CheckupError as exc:
        raise _err(exc) from exc
    pdf = await run_in_threadpool(service.build_pdf, row, False)
    return _pdf_response(pdf, service.pdf_filename(row))


# ── Admin ─────────────────────────────────────────────────────────────────────

def _filters(q: str | None = None, band: str | None = None, year: str | None = None, college: str | None = None,
             source: str | None = None, lead_status: str | None = None, leads: bool = False,
             min_score: int | None = Query(None, ge=0, le=100), max_score: int | None = Query(None, ge=0, le=100),
             date_from: str | None = None, date_to: str | None = None) -> dict:
    try:
        return {"q": (q or "").strip()[:100], "band": band, "year": year, "college": college, "source": source,
                "lead_status": lead_status, "leads": leads, "min_score": min_score, "max_score": max_score,
                "date_from": service.parse_date(date_from), "date_to": service.parse_date(date_to)}
    except service.CheckupError as exc:
        raise _err(exc) from exc


@router.get("/admin/stats")
def admin_stats(f: dict = Depends(_filters), _: str = Depends(require_admin)) -> dict:
    return service.admin_stats(f)


@router.get("/admin/list")
def admin_list(f: dict = Depends(_filters), page: int = Query(1, ge=1), limit: int = Query(25, ge=1, le=100),
               _: str = Depends(require_admin)) -> dict:
    return service.admin_list(f, page, limit)


@router.get("/admin/export.csv")
def admin_export(f: dict = Depends(_filters), _: str = Depends(require_admin)) -> Response:
    stamp = datetime.utcnow().strftime("%Y%m%d")
    return Response(content="﻿" + service.export_csv(f), media_type="text/csv; charset=utf-8", headers={
        "Content-Disposition": f'attachment; filename="job_readiness_{stamp}.csv"', "Cache-Control": "no-store"})


@router.get("/admin/pdfs.zip")
async def admin_zip(f: dict = Depends(_filters), _: str = Depends(require_admin)) -> Response:
    def build() -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for row in service.admin_rows(f, limit=500):
                z.writestr(service.pdf_filename(row, True), service.build_pdf(row, True))
        return buf.getvalue()
    data = await run_in_threadpool(build)
    stamp = datetime.utcnow().strftime("%Y%m%d")
    return Response(content=data, media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="job_readiness_pdfs_{stamp}.zip"', "Cache-Control": "no-store"})


@router.get("/admin/r/{ref}")
def admin_get(ref: str, _: str = Depends(require_admin)) -> dict:
    try:
        return service.admin_get(ref)
    except service.CheckupError as exc:
        raise _err(exc) from exc


@router.patch("/admin/r/{ref}")
def admin_update(ref: str, data: dict = Body(...), _: str = Depends(require_admin)) -> dict:
    try:
        return service.admin_update(ref, data)
    except service.CheckupError as exc:
        raise _err(exc) from exc


@router.delete("/admin/r/{ref}")
def admin_delete(ref: str, _: str = Depends(require_admin)) -> dict:
    try:
        service.admin_delete(ref)
    except service.CheckupError as exc:
        raise _err(exc) from exc
    return {"deleted": True}


@router.get("/admin/r/{ref}/pdf")
async def admin_pdf(ref: str, full: bool = True, _: str = Depends(require_admin)) -> Response:
    try:
        row = service.admin_row(ref)
    except service.CheckupError as exc:
        raise _err(exc) from exc
    pdf = await run_in_threadpool(service.build_pdf, row, full)
    return _pdf_response(pdf, service.pdf_filename(row, full))
