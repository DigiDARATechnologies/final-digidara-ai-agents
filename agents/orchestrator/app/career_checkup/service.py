"""Career Health Checkup: scoring, the personalised report, storage, admin queries and PDFs.

The score is worked out here from fixed points; the AI (config.LLM_MODEL, the same OpenAI
key the agents use) only writes the wording of the suggestions. If the AI is not
configured or fails, the report is built from the ready-written tips in content.py.
"""
from __future__ import annotations

import csv
import io
import json
import logging
import os
import re
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

from sqlalchemy import func, or_, select

from app import config
from app.career_checkup import content as C
from app.career_checkup.models import CareerCheckup
from app.db import get_session

logger = logging.getLogger("orchestrator.career_checkup")

# Self-rating counts 70%, the check questions 30%, in every area that has a check question.
SELF_WEIGHT = 0.7


class CheckupError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


# ── Scoring (the only source of the score) ─────────────────────────────────────

def band_for(total: int) -> str:
    band = "not_ready"
    for key in C.BAND_ORDER:
        if total >= C.BANDS[key]["min"]:
            band = key
    return band


def score(answers: dict, proof: dict, worry: str | None = None) -> dict:
    """answers: {"Q01": "b", ...} (all 10 required); proof: {"P01": "b", ...} (optional).
    Each area is out of 20, the total out of 100."""
    points = {}
    for qid in C.QUESTION_ORDER:
        q = C.QUESTION_BY_ID[qid]
        opt = next((o for o in q["options"] if o["id"] == answers.get(qid)), None)
        if opt is None:
            raise CheckupError(400, f"Please answer question {qid[1:].lstrip('0')}.")
        points[qid] = opt["points"]

    proof_result = {}
    for p in C.PROOF:
        given = proof.get(p["id"])
        proof_result[p["id"]] = {"given": given, "correct": given == p["answer"], "area": p["area"]}

    self_scores, proof_ratio, areas = {}, {}, {}
    for key in C.AREA_ORDER:
        ids = [q for q in C.QUESTION_ORDER if C.QUESTION_BY_ID[q]["area"] == key]
        self_scores[key] = round(sum(points[i] for i in ids) * 20 / (10 * len(ids)))
        checks = [r for r in proof_result.values() if r["area"] == key]
        if checks:
            proof_ratio[key] = sum(1 for r in checks if r["correct"]) / len(checks)
            areas[key] = round(self_scores[key] * SELF_WEIGHT + proof_ratio[key] * 20 * (1 - SELF_WEIGHT))
        else:
            areas[key] = self_scores[key]
    total = sum(areas.values())

    worry_area = C.WORRY_BY_KEY.get(worry or "", {}).get("area")
    priorities = sorted(C.AREA_ORDER, key=lambda k: (areas[k], 0 if k == worry_area else 1, C.AREA_ORDER.index(k)))[:2]
    rest = [k for k in C.AREA_ORDER if k not in priorities]
    strengths = sorted(rest, key=lambda k: (-areas[k], C.AREA_ORDER.index(k)))[:2]
    lowest = sorted(C.QUESTION_ORDER, key=lambda q: (points[q], C.QUESTION_ORDER.index(q)))[:3]

    reality = []
    for key, ratio in proof_ratio.items():
        label = C.AREA_LABEL[key]
        if self_scores[key] >= 15 and ratio < 0.5:
            reality.append({"area": key, "kind": "overrated",
                            "text": f"You rated {label.lower()} as strong, but missed the check question. Practise a little more before your interviews."})
        elif self_scores[key] <= 5 and ratio == 1:
            reality.append({"area": key, "kind": "underrated",
                            "text": f"You rated {label.lower()} low, but got the check question right. You know more than you think!"})

    return {
        "points": points, "proof": proof_result, "self_scores": self_scores, "areas": areas,
        "total": total, "band": band_for(total), "priorities": priorities, "strengths": strengths,
        "lowest_questions": lowest, "reality": reality,
        "proof_correct": sum(1 for r in proof_result.values() if r["correct"]), "proof_total": len(C.PROOF),
    }


def _agent(cid: str, why: str | None = None) -> dict:
    c = C.CATALOG_BY_ID[cid]
    return {"id": cid, "name": c["name"], "url": f"/agents/{cid}/", "why": why or c["why"]}


def base_report(result: dict, profile: dict) -> dict:
    """The report from ready-written text; the AI may replace the wording later."""
    band = C.BANDS[result["band"]]
    p1, p2 = result["priorities"]
    name = (profile.get("name") or "").split(" ")[0] or "there"
    summary = (f"Hi {name}, your Job-Ready Score is {result['total']}/100, which puts you in the "
               f"{band['label']} band. Your biggest gains will come from {C.AREA_LABEL[p1].lower()} "
               f"and {C.AREA_LABEL[p2].lower()}.")
    plan = [f"{C.AREA_PLAN[p1][i]}" if i % 2 == 0 else f"{C.AREA_PLAN[p2][i]}" for i in range(4)]
    agents, seen = [], set()
    for area in result["priorities"]:
        for c in C.CATALOG:
            if area in c["areas"] and c["id"] not in seen:
                agents.append(_agent(c["id"]))
                seen.add(c["id"])
                break
    if len(agents) < 3:
        for c in C.CATALOG:
            if c["id"] not in seen and set(c["areas"]) & set(result["priorities"]):
                agents.append(_agent(c["id"]))
                break
    return {
        "summary": summary,
        "next_step": band["next"],
        "actions": [C.QUESTION_BY_ID[q]["tip"] for q in result["lowest_questions"]],
        "plan": plan,
        "agents": agents[:3],
    }


AI_SYSTEM_PROMPT = """You are a friendly, practical career mentor at SkillDARA (India). You write the \
personal part of a "Job Readiness" report for a college student or fresher, in simple English.

Rules:
- Base every point on the student's actual answers, area scores and priority areas.
- Recommend ONLY SkillDARA agents from the catalogue given, by their exact "id". Pick 2 or 3 that best fit \
the priority areas, stated worry and target role.
- Never promise a job, placement, salary or package. No guarantees. Warm, encouraging, respectful.
- summary: 2 sentences (max 300 characters) on what the score means for this student and their target role.
- actions: exactly 3 concrete things to start this month (max 160 characters each), weakest answers first.
- plan: exactly 4 strings, Week 1 to Week 4 (max 130 characters each), without the "Week N:" prefix.
- agents: [{"id": catalogue id, "why": one sentence, max 110 characters, linking it to this student's gap}].
- Output strictly valid JSON: {"summary": str, "actions": [str,str,str], "plan": [str,str,str,str], "agents": [...]}. No markdown."""


def _clean(value, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    value = re.sub(r"\s+", " ", value).strip().strip('"')
    return value[:limit] if value else None


def ai_personalise(base: dict, result: dict, profile: dict, answers: dict) -> tuple[dict, bool]:
    """Returns (report, ai_generated). Never raises: on any failure the base report is kept."""
    if not os.environ.get("OPENAI_API_KEY") and str(config.LLM_MODEL).startswith("gpt"):
        return base, False
    lines = []
    for qid in C.QUESTION_ORDER:
        q = C.QUESTION_BY_ID[qid]
        opt = next(o for o in q["options"] if o["id"] == answers[qid])
        lines.append({"area": C.AREA_LABEL[q["area"]], "question": q["text"], "answer": opt["text"], "points": opt["points"]})
    # Privacy: no name, mobile, email or college goes to the model.
    context = {
        "year": profile.get("year"), "degree": profile.get("degree"), "target_role": profile.get("target_role"),
        "stated_worry": C.WORRY_BY_KEY.get(profile.get("worry") or "", {}).get("label", "not given"),
        "total_score": result["total"], "band": C.BANDS[result["band"]]["label"],
        "area_scores_out_of_20": {C.AREA_LABEL[k]: v for k, v in result["areas"].items()},
        "priority_areas": [C.AREA_LABEL[k] for k in result["priorities"]],
        "strength_areas": [C.AREA_LABEL[k] for k in result["strengths"]],
        **({"check_questions": f"{result['proof_correct']} of {result['proof_total']} correct",
            "reality_check": [r["text"] for r in result["reality"]]} if result["proof_total"] else {}),
        "answers": lines,
        "catalogue": [{"id": c["id"], "name": c["name"], "fits": [C.AREA_LABEL[a] for a in c["areas"]],
                       "what_it_does": c["desc"]} for c in C.CATALOG],
    }
    try:
        import litellm
        response = litellm.completion(
            model=config.LLM_MODEL, temperature=0.4, max_tokens=1200,
            response_format={"type": "json_object"},
            messages=[{"role": "system", "content": AI_SYSTEM_PROMPT},
                      {"role": "user", "content": json.dumps(context, ensure_ascii=False)}],
            timeout=45,
        )
        data = json.loads(response.choices[0].message.content or "{}")
    except Exception:  # noqa: BLE001 - network, quota, JSON: fall back to the ready-written report
        logger.warning("career checkup AI report failed; using the ready-written report", exc_info=True)
        return base, False

    report = json.loads(json.dumps(base))
    summary = _clean(data.get("summary"), 400)
    actions = [s for s in (_clean(x, 200) for x in data.get("actions") or []) if s]
    plan = [re.sub(r"^Week\s*\d+\s*[:\-–]\s*", "", s) for s in (_clean(x, 170) for x in data.get("plan") or []) if s]
    agents = []
    for item in data.get("agents") or []:
        cid = item.get("id") if isinstance(item, dict) else None
        why = _clean(item.get("why"), 150) if isinstance(item, dict) else None
        if cid in C.CATALOG_BY_ID and why and cid not in [a["id"] for a in agents]:
            agents.append(_agent(cid, why))
    if summary:
        report["summary"] = summary
    if len(actions) >= 3:
        report["actions"] = actions[:3]
    if len(plan) >= 4:
        report["plan"] = plan[:4]
    if agents:
        report["agents"] = agents[:3]
    return report, True


# ── Public: config, submit, read ───────────────────────────────────────────────

def public_config() -> dict:
    return {
        "version": C.QUESTION_VERSION,
        "areas": C.AREAS,
        "questions": [{"id": q["id"], "area": q["area"], "text": q["text"],
                       "options": [{"id": o["id"], "text": o["text"]} for o in q["options"]]} for q in C.QUESTIONS],
        "proof": [{"id": p["id"], "text": p["text"], "options": p["options"]} for p in C.PROOF],
        "worries": [{"key": w["key"], "label": w["label"]} for w in C.WORRIES],
        "years": C.YEARS,
        "bands": [{"key": k, "label": C.BANDS[k]["label"], "min": C.BANDS[k]["min"]} for k in C.BAND_ORDER],
    }


def _txt(value, limit: int) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def clean_profile(data: dict) -> dict:
    p = {
        "name": _txt(data.get("name"), 120), "mobile": re.sub(r"[^\d+]", "", str(data.get("mobile") or ""))[:20],
        "email": _txt(data.get("email"), 255).lower(), "college": _txt(data.get("college"), 200),
        "degree": _txt(data.get("degree"), 120), "year": _txt(data.get("year"), 40),
        "target_role": _txt(data.get("target_role"), 120), "city": _txt(data.get("city"), 80),
        "worry": data.get("worry") if data.get("worry") in C.WORRY_BY_KEY else "",
        "source": re.sub(r"[^A-Za-z0-9_.-]", "", str(data.get("source") or ""))[:80],
    }
    if len(p["name"]) < 2:
        raise CheckupError(400, "Please enter your name.")
    if not re.fullmatch(r"\+?\d{10,15}", p["mobile"]):
        raise CheckupError(400, "Please enter a valid mobile number.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", p["email"]):
        raise CheckupError(400, "Please enter a valid email address.")
    for key, label in (("college", "college"), ("degree", "degree and branch"), ("target_role", "target role")):
        if len(p[key]) < 2:
            raise CheckupError(400, f"Please enter your {label}.")
    if p["year"] not in C.YEARS:
        raise CheckupError(400, "Please choose your year of study.")
    return p


def _new_ref(session) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(10):
        ref = "CHC-" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not session.scalar(select(CareerCheckup.id).where(CareerCheckup.ref == ref)):
            return ref
    raise CheckupError(500, "Please try again.")


def submit(data: dict) -> dict:
    profile = clean_profile(data.get("profile") or {})
    answers = data.get("answers") if isinstance(data.get("answers"), dict) else {}
    proof = data.get("proof") if isinstance(data.get("proof"), dict) else {}
    proof = {k: v for k, v in proof.items() if k in C.PROOF_BY_ID and isinstance(v, str)}
    consent = data.get("consent") if isinstance(data.get("consent"), dict) else {}
    age_ok = bool(consent.get("age_confirmed"))
    channels = [c for c in consent.get("channels") or [] if c in C.CONSENT_CHANNELS]
    # Under 18s need a parent's consent to be contacted (DPDP Act): no follow-up without the age check.
    contact = bool(consent.get("contact")) and age_ok and bool(channels)

    result = score(answers, proof, profile["worry"])
    report, ai = ai_personalise(base_report(result, profile), result, profile, answers)
    report["band_label"] = C.BANDS[result["band"]]["label"]

    session = get_session()
    try:
        row = CareerCheckup(
            ref=_new_ref(session), view_token=secrets.token_urlsafe(24), **profile,
            age_confirmed=age_ok, contact_consent=contact, consent_channels=channels if contact else [],
            answers={q: answers[q] for q in C.QUESTION_ORDER}, proof_answers=proof,
            area_scores=result["areas"], total=result["total"], band=result["band"],
            report={**report, "result": result}, ai_generated=ai, question_version=C.QUESTION_VERSION,
        )
        session.add(row)
        session.commit()
        return {**public_view(row), "view_token": row.view_token}
    finally:
        session.close()


def public_view(row: CareerCheckup) -> dict:
    result = row.report.get("result", {})
    return {
        "ref": row.ref, "name": row.name, "target_role": row.target_role,
        "total": row.total, "band": row.band, "band_label": C.BANDS[row.band]["label"],
        "areas": [{"key": k, "label": C.AREA_LABEL[k], "score": row.area_scores.get(k, 0)} for k in C.AREA_ORDER],
        "strengths": [C.AREA_LABEL[k] for k in result.get("strengths", [])],
        "priorities": [C.AREA_LABEL[k] for k in result.get("priorities", [])],
        "reality": result.get("reality", []),
        "proof": [{"id": p["id"], "text": p["text"], "correct": result.get("proof", {}).get(p["id"], {}).get("correct", False),
                   "explain": p["explain"]} for p in C.PROOF],
        "proof_correct": result.get("proof_correct", 0), "proof_total": result.get("proof_total", len(C.PROOF)),
        "summary": row.report.get("summary"), "next_step": row.report.get("next_step"),
        "actions": row.report.get("actions", []), "plan": row.report.get("plan", []),
        "agents": row.report.get("agents", []), "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def _by_ref(session, ref: str) -> CareerCheckup:
    row = session.scalar(select(CareerCheckup).where(CareerCheckup.ref == ref))
    if row is None:
        raise CheckupError(404, "Report not found.")
    return row


def public_get(ref: str, token: str) -> tuple[dict, CareerCheckup]:
    session = get_session()
    try:
        row = _by_ref(session, ref)
        if not token or not secrets.compare_digest(row.view_token, token):
            raise CheckupError(404, "Report not found.")
        session.expunge(row)
        return public_view(row), row
    finally:
        session.close()


# ── Admin ──────────────────────────────────────────────────────────────────────

def _filtered(stmt, f: dict):
    if f.get("q"):
        like = f"%{f['q']}%"
        stmt = stmt.where(or_(CareerCheckup.name.like(like), CareerCheckup.mobile.like(like),
                              CareerCheckup.email.like(like), CareerCheckup.ref.like(like)))
    for key in ("band", "year", "college", "source", "lead_status"):
        if f.get(key):
            stmt = stmt.where(getattr(CareerCheckup, key) == f[key])
    if f.get("leads"):
        stmt = stmt.where(CareerCheckup.contact_consent.is_(True))
    if f.get("min_score") is not None:
        stmt = stmt.where(CareerCheckup.total >= f["min_score"])
    if f.get("max_score") is not None:
        stmt = stmt.where(CareerCheckup.total <= f["max_score"])
    if f.get("date_from"):
        stmt = stmt.where(CareerCheckup.created_at >= f["date_from"])
    if f.get("date_to"):
        stmt = stmt.where(CareerCheckup.created_at < f["date_to"] + timedelta(days=1))
    return stmt


def admin_stats(f: dict) -> dict:
    session = get_session()
    try:
        rows = session.scalars(_filtered(select(CareerCheckup), f)).all()
        n = len(rows)
        bands = {k: 0 for k in C.BAND_ORDER}
        area_sum = {k: 0 for k in C.AREA_ORDER}
        colleges, days, worries = {}, {}, {}
        for r in rows:
            bands[r.band] = bands.get(r.band, 0) + 1
            for k in C.AREA_ORDER:
                area_sum[k] += (r.area_scores or {}).get(k, 0)
            colleges[r.college] = colleges.get(r.college, 0) + 1
            if r.created_at:
                d = r.created_at.date().isoformat()
                days[d] = days.get(d, 0) + 1
            if r.worry:
                worries[r.worry] = worries.get(r.worry, 0) + 1
        area_avg = {k: round(area_sum[k] / n, 1) if n else 0 for k in C.AREA_ORDER}
        return {
            "completed": n,
            "avg_score": round(sum(r.total for r in rows) / n) if n else 0,
            "leads": sum(1 for r in rows if r.contact_consent),
            "ai_reports": sum(1 for r in rows if r.ai_generated),
            "bands": [{"key": k, "label": C.BANDS[k]["label"], "count": bands[k]} for k in C.BAND_ORDER],
            "areas": [{"key": k, "label": C.AREA_LABEL[k], "avg": area_avg[k]} for k in C.AREA_ORDER],
            "weakest_area": C.AREA_LABEL[min(area_avg, key=area_avg.get)] if n else None,
            "top_colleges": sorted(({"college": c, "count": v} for c, v in colleges.items()), key=lambda x: -x["count"])[:10],
            "worries": [{"label": C.WORRY_BY_KEY[w]["label"], "count": v} for w, v in sorted(worries.items(), key=lambda x: -x[1])],
            "daily": [{"date": d, "count": days[d]} for d in sorted(days)][-30:],
        }
    finally:
        session.close()


def _row_summary(r: CareerCheckup) -> dict:
    return {
        "ref": r.ref, "name": r.name, "mobile": r.mobile, "email": r.email, "college": r.college,
        "degree": r.degree, "year": r.year, "target_role": r.target_role, "city": r.city,
        "total": r.total, "band": r.band, "band_label": C.BANDS[r.band]["label"],
        "contact_consent": r.contact_consent, "lead_status": r.lead_status, "source": r.source,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def admin_list(f: dict, page: int, limit: int) -> dict:
    session = get_session()
    try:
        total = session.scalar(_filtered(select(func.count(CareerCheckup.id)), f)) or 0
        rows = session.scalars(_filtered(select(CareerCheckup), f).order_by(CareerCheckup.created_at.desc())
                               .offset((page - 1) * limit).limit(limit)).all()
        filters = {
            "colleges": sorted(c for c in session.scalars(select(CareerCheckup.college).distinct()).all() if c),
            "sources": sorted(s for s in session.scalars(select(CareerCheckup.source).distinct()).all() if s),
        }
        return {"total": total, "page": page, "limit": limit, "rows": [_row_summary(r) for r in rows], "filters": filters}
    finally:
        session.close()


def full_answers(r: CareerCheckup) -> dict:
    """Every question with the answer the student picked, for the dashboard and admin PDF."""
    questions = []
    for qid in C.QUESTION_ORDER:
        q = C.QUESTION_BY_ID[qid]
        picked = (r.answers or {}).get(qid)
        opt = next((o for o in q["options"] if o["id"] == picked), None)
        questions.append({"id": qid, "area": C.AREA_LABEL[q["area"]], "question": q["text"],
                          "answer": opt["text"] if opt else "—", "points": opt["points"] if opt else 0, "max": 10})
    proof = []
    for p in C.PROOF:
        given = (r.proof_answers or {}).get(p["id"])
        given_text = next((o["text"] for o in p["options"] if o["id"] == given), "Not answered")
        right_text = next(o["text"] for o in p["options"] if o["id"] == p["answer"])
        proof.append({"id": p["id"], "area": C.AREA_LABEL[p["area"]], "question": p["text"], "answer": given_text,
                      "correct_answer": right_text, "correct": given == p["answer"]})
    return {"questions": questions, "proof": proof}


def admin_get(ref: str) -> dict:
    session = get_session()
    try:
        r = _by_ref(session, ref)
        return {
            **_row_summary(r),
            "worry": C.WORRY_BY_KEY.get(r.worry, {}).get("label", ""),
            "age_confirmed": r.age_confirmed, "consent_channels": r.consent_channels or [],
            "admin_note": r.admin_note or "", "ai_generated": r.ai_generated, "question_version": r.question_version,
            **full_answers(r), "report": public_view(r),
        }
    finally:
        session.close()


def admin_update(ref: str, data: dict) -> dict:
    session = get_session()
    try:
        r = _by_ref(session, ref)
        if "lead_status" in data:
            if data["lead_status"] not in C.LEAD_STATUSES:
                raise CheckupError(400, "Unknown status.")
            r.lead_status = data["lead_status"]
        if "admin_note" in data:
            r.admin_note = _txt(data["admin_note"], 2000)
        session.commit()
    finally:
        session.close()
    return admin_get(ref)


def admin_delete(ref: str) -> None:
    session = get_session()
    try:
        session.delete(_by_ref(session, ref))
        session.commit()
    finally:
        session.close()


def admin_rows(f: dict, limit: int = 5000) -> list[CareerCheckup]:
    session = get_session()
    try:
        rows = session.scalars(_filtered(select(CareerCheckup), f).order_by(CareerCheckup.created_at.desc()).limit(limit)).all()
        for r in rows:
            session.expunge(r)
        return list(rows)
    finally:
        session.close()


def admin_row(ref: str) -> CareerCheckup:
    session = get_session()
    try:
        r = _by_ref(session, ref)
        session.expunge(r)
        return r
    finally:
        session.close()


def export_csv(f: dict) -> str:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Ref", "Date", "Name", "Mobile", "Email", "College", "Degree", "Year", "Target role", "City",
                "Biggest worry", "Source", "Score", "Band"] + [C.AREA_LABEL[k] for k in C.AREA_ORDER] +
               [f"{q} {C.QUESTION_BY_ID[q]['text']}" for q in C.QUESTION_ORDER] +
               [f"{p['id']} correct" for p in C.PROOF] + ["Contact consent", "Channels", "Lead status", "Note"])
    for r in admin_rows(f):
        fa = full_answers(r)
        w.writerow([r.ref, r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "", r.name, r.mobile, r.email,
                    r.college, r.degree, r.year, r.target_role, r.city, C.WORRY_BY_KEY.get(r.worry, {}).get("label", ""),
                    r.source, r.total, C.BANDS[r.band]["label"]] + [(r.area_scores or {}).get(k, 0) for k in C.AREA_ORDER] +
                   [q["answer"] for q in fa["questions"]] + ["Yes" if p["correct"] else "No" for p in fa["proof"]] +
                   ["Yes" if r.contact_consent else "No", ", ".join(r.consent_channels or []), r.lead_status, r.admin_note or ""])
    return out.getvalue()


# ── PDF ────────────────────────────────────────────────────────────────────────

# The same logo as the site navbar (src/assets/skilldara-logo.png).
LOGO = Path(__file__).resolve().parent / "assets" / "skilldara-logo.png"
BRAND = "#17348e"


def build_pdf(r: CareerCheckup, full: bool = False) -> bytes:
    """The student's report. full=True adds the complete answer sheet and contact details (admin)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.lib.utils import ImageReader
    from reportlab.graphics.shapes import Drawing, Rect
    from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    view = public_view(r)
    ss = getSampleStyleSheet()
    body = ParagraphStyle("b", parent=ss["Normal"], fontSize=9.5, leading=13.5)
    small = ParagraphStyle("s", parent=body, fontSize=8, leading=11, textColor=colors.HexColor("#555555"))
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=18, leading=22, textColor=colors.HexColor(BRAND), alignment=0)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=12, leading=15, spaceBefore=8, spaceAfter=4,
                        textColor=colors.HexColor(BRAND))
    E = lambda s: escape(str(s or ""))  # noqa: E731

    story = []
    if LOGO.exists():
        w, h = ImageReader(str(LOGO)).getSize()
        story.append(Image(str(LOGO), width=55 * mm, height=55 * mm * h / w, hAlign="LEFT", mask="auto"))
        story.append(Spacer(1, 10))
    story.append(Paragraph("Job Readiness Report", h1))
    date = r.created_at.strftime("%d %b %Y") if r.created_at else ""
    story.append(Paragraph(f"{E(r.name)} · {E(r.target_role)} · {E(r.year)} · Ref {E(r.ref)} · {date}", small))
    story.append(Spacer(1, 8))

    score_tbl = Table([[Paragraph(f"<font size=26 color='{BRAND}'><b>{view['total']}</b></font><font size=11>/100</font>", body),
                        Paragraph(f"<b>Job-Ready Score</b><br/>Band: <b>{E(view['band_label'])}</b>"
                                  + (f"<br/>Check questions: {view['proof_correct']}/{view['proof_total']} correct"
                                     if view["proof_total"] else ""), body)]],
                      colWidths=[38 * mm, 132 * mm])
    score_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#eef2fb")),
                                   ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#c9d3ee")),
                                   ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 8),
                                   ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    story += [score_tbl, Spacer(1, 6), Paragraph(E(view["summary"]), body)]

    story.append(Paragraph("Your score by area", h2))
    def bar(value: int):
        d = Drawing(90 * mm, 4 * mm)
        d.add(Rect(0, 0.5 * mm, 88 * mm, 3 * mm, rx=1.5 * mm, ry=1.5 * mm, fillColor=colors.HexColor("#e5e9f5"), strokeColor=None))
        if value > 0:
            fill = "#16a34a" if value >= 15 else "#f59e0b" if value >= 9 else "#dc2626"
            d.add(Rect(0, 0.5 * mm, 88 * mm * value / 20, 3 * mm, rx=1.5 * mm, ry=1.5 * mm,
                       fillColor=colors.HexColor(fill), strokeColor=None))
        return d

    rows = [["Area", "Score", ""]]
    for a in view["areas"]:
        rows.append([a["label"], f"{a['score']}/20", bar(a["score"])])
    t = Table(rows, colWidths=[60 * mm, 20 * mm, 90 * mm])
    t.setStyle(TableStyle([("FONTSIZE", (0, 0), (-1, -1), 9), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                           ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("LINEBELOW", (0, 0), (-1, 0), 0.5, colors.grey),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    story.append(t)
    story.append(Paragraph(f"<b>Strengths:</b> {E(', '.join(view['strengths']))} &nbsp;&nbsp; "
                           f"<b>Focus on:</b> {E(', '.join(view['priorities']))}", body))
    if view["reality"]:
        story.append(Paragraph("Reality check", h2))
        for x in view["reality"]:
            story.append(Paragraph("• " + E(x["text"]), body))

    story.append(Paragraph("3 things to start this month", h2))
    for i, a in enumerate(view["actions"], 1):
        story.append(Paragraph(f"{i}. {E(a)}", body))
    story.append(Paragraph("Your 4-week plan", h2))
    for i, p in enumerate(view["plan"], 1):
        story.append(Paragraph(f"<b>Week {i}:</b> {E(p)}", body))
    story.append(Paragraph("Recommended SkillDARA agents", h2))
    for a in view["agents"]:
        story.append(Paragraph(f"<b>{E(a['name'])}</b> – {E(a['why'])} "
                               f"<font color='{BRAND}'>skilldara.com{E(a['url'])}</font>", body))
    story.append(Spacer(1, 6))
    story.append(Paragraph(f"<b>Next step:</b> {E(view['next_step'])}", body))

    if full:
        fa = full_answers(r)
        story.append(PageBreak())
        story.append(Paragraph("Full answer sheet (admin copy)", h1))
        info = [["Name", r.name, "Mobile", r.mobile], ["Email", r.email, "City", r.city],
                ["College", r.college, "Year", r.year], ["Degree", r.degree, "Target role", r.target_role],
                ["Biggest worry", C.WORRY_BY_KEY.get(r.worry, {}).get("label", "—"), "Source", r.source or "—"],
                ["Contact consent", ("Yes – " + ", ".join(r.consent_channels or [])) if r.contact_consent else "No",
                 "18 or older", "Yes" if r.age_confirmed else "No"],
                ["Lead status", r.lead_status, "AI report", "Yes" if r.ai_generated else "No (ready-written)"]]
        it = Table([[Paragraph(f"<b>{E(a)}</b>", small), Paragraph(E(b), small), Paragraph(f"<b>{E(c)}</b>", small),
                     Paragraph(E(d), small)] for a, b, c, d in info], colWidths=[28 * mm, 57 * mm, 28 * mm, 57 * mm])
        it.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cccccc")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story += [it, Paragraph("Self-rating questions", h2)]
        qrows = [[Paragraph(f"<b>{h}</b>", small) for h in ("#", "Area", "Question", "Answer", "Pts")]]
        for q in fa["questions"]:
            qrows.append([Paragraph(q["id"], small), Paragraph(E(q["area"]), small), Paragraph(E(q["question"]), small),
                          Paragraph(E(q["answer"]), small), Paragraph(f"{q['points']}/10", small)])
        qt = Table(qrows, colWidths=[11 * mm, 27 * mm, 58 * mm, 60 * mm, 14 * mm], repeatRows=1)
        qt.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cccccc")),
                                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2fb")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story.append(qt)
    if full and fa["proof"]:
        story.append(Paragraph("Check questions (Prove it)", h2))
        prows = [[Paragraph(f"<b>{h}</b>", small) for h in ("#", "Question", "Their answer", "Right answer", "")]]
        for p in fa["proof"]:
            prows.append([Paragraph(p["id"], small), Paragraph(E(p["question"]), small), Paragraph(E(p["answer"]), small),
                          Paragraph(E(p["correct_answer"]), small),
                          Paragraph("<font color='#15803d'><b>Right</b></font>" if p["correct"] else "<font color='#b91c1c'><b>Wrong</b></font>", small)])
        pt = Table(prows, colWidths=[11 * mm, 58 * mm, 42 * mm, 42 * mm, 17 * mm], repeatRows=1)
        pt.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#cccccc")),
                                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2fb")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
        story.append(pt)
    if full:
        if r.admin_note:
            story += [Paragraph("Admin note", h2), Paragraph(E(r.admin_note), body)]

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(20 * mm, 10 * mm, "SkillDARA · www.skilldara.com · AI agents to get you job-ready")
        canvas.drawRightString(190 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    buf = io.BytesIO()
    SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=15 * mm, bottomMargin=18 * mm,
                      title=f"Job Readiness Report – {r.name}").build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


def pdf_filename(r: CareerCheckup, full: bool = False) -> str:
    safe = re.sub(r"[^A-Za-z0-9]+", "_", r.name).strip("_") or "student"
    return f"Job_Readiness_Report_{safe}_{r.ref}{'_full' if full else ''}.pdf"


def parse_date(value: str | None):
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y-%m-%d")
    except ValueError:
        raise CheckupError(400, "Dates must be YYYY-MM-DD.") from None
