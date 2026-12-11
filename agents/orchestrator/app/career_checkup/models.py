"""One row per completed Career Health Checkup."""
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _utc_now() -> datetime:
    return datetime.utcnow()


def _uuid() -> str:
    return uuid.uuid4().hex


class CareerCheckup(Base):
    __tablename__ = "career_checkups"
    __table_args__ = (
        Index("ix_cc_created", "created_at"),
        Index("ix_cc_band", "band"),
        Index("ix_cc_college", "college"),
    )

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    ref: Mapped[str] = mapped_column(String(16), unique=True)
    # Lets the student reopen their own report and PDF without an account.
    view_token: Mapped[str] = mapped_column(String(64))

    name: Mapped[str] = mapped_column(String(120))
    mobile: Mapped[str] = mapped_column(String(20))
    email: Mapped[str] = mapped_column(String(255))
    college: Mapped[str] = mapped_column(String(200))
    degree: Mapped[str] = mapped_column(String(120))
    year: Mapped[str] = mapped_column(String(40))
    target_role: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(80), default="")
    worry: Mapped[str] = mapped_column(String(20), default="")
    source: Mapped[str] = mapped_column(String(80), default="")

    age_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    contact_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_channels: Mapped[list] = mapped_column(JSON, default=list)

    answers: Mapped[dict] = mapped_column(JSON)
    proof_answers: Mapped[dict] = mapped_column(JSON)
    area_scores: Mapped[dict] = mapped_column(JSON)
    total: Mapped[int] = mapped_column(Integer)
    band: Mapped[str] = mapped_column(String(20))
    report: Mapped[dict] = mapped_column(JSON)
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    question_version: Mapped[str] = mapped_column(String(40))

    lead_status: Mapped[str] = mapped_column(String(20), default="new")
    admin_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now)
