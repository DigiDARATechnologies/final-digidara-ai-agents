"""Hiring partners: companies that collaborate with SkillDARA to hire its
job-ready learners.

A company asks to collaborate (HiringPartnerRequest, from the public /hire
page); SkillDARA's team approves it from the admin panel, which creates its
login (HiringPartner) with a username and password the team hands over. A
signed-in partner browses learners whose job readiness is at or above the
threshold, shortlists them (HiringShortlist) and asks the team to arrange an
interview (HiringInterest). A learner can keep themselves out of the pool
(HiringOptOut).
"""
import uuid
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, PrimaryKeyConstraint, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _utc_now() -> datetime:
    return datetime.utcnow()


def _uuid() -> str:
    return uuid.uuid4().hex


class HiringPartnerRequest(Base):
    """A company's request to collaborate, waiting for the team's review."""

    __tablename__ = "hiring_partner_requests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    company_name: Mapped[str] = mapped_column(String(200))
    website: Mapped[str] = mapped_column(String(255), default="")
    industry: Mapped[str] = mapped_column(String(120), default="")
    company_size: Mapped[str] = mapped_column(String(40), default="")
    city: Mapped[str] = mapped_column(String(120), default="")
    contact_name: Mapped[str] = mapped_column(String(200))
    designation: Mapped[str] = mapped_column(String(120), default="")
    email: Mapped[str] = mapped_column(String(255), index=True)
    phone: Mapped[str] = mapped_column(String(32), default="")
    roles: Mapped[str] = mapped_column(Text, default="")
    openings: Mapped[int | None] = mapped_column(Integer, nullable=True)
    skills: Mapped[list] = mapped_column(JSON, default=list)
    employment_types: Mapped[list] = mapped_column(JSON, default=list)
    locations: Mapped[str] = mapped_column(String(255), default="")
    message: Mapped[str] = mapped_column(Text, default="")
    # "pending", "approved" or "rejected".
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    emailed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    admin_note: Mapped[str] = mapped_column(Text, default="")
    reviewed_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    partner_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now, index=True)


class HiringPartner(Base):
    """An approved company's login. Separate from learner accounts: its
    sessions are signed with their own key (hiring/security.py), so a partner
    can never use learner or admin endpoints."""

    __tablename__ = "hiring_partners"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    request_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    company_name: Mapped[str] = mapped_column(String(200))
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    contact_name: Mapped[str] = mapped_column(String(200), default="")
    email: Mapped[str] = mapped_column(String(255), default="")
    phone: Mapped[str] = mapped_column(String(32), default="")
    website: Mapped[str] = mapped_column(String(255), default="")
    industry: Mapped[str] = mapped_column(String(120), default="")
    # "active" or "suspended".
    status: Mapped[str] = mapped_column(String(16), default="active")
    # In every session token; bumping it signs the partner out everywhere.
    session_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now)


class HiringShortlist(Base):
    """A learner a partner saved to look at again."""

    __tablename__ = "hiring_shortlist"

    partner_id: Mapped[str] = mapped_column(String(32), ForeignKey("hiring_partners.id", ondelete="CASCADE"))
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now)

    __table_args__ = (PrimaryKeyConstraint("partner_id", "user_id"),)


class HiringInterest(Base):
    """A partner asking the team to arrange an interview with a learner. The
    team, not the partner, gets the learner's contact details."""

    __tablename__ = "hiring_interests"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    partner_id: Mapped[str] = mapped_column(String(32), ForeignKey("hiring_partners.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(String(32), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(200), default="")
    message: Mapped[str] = mapped_column(Text, default="")
    emailed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now, index=True)


class HiringOptOut(Base):
    """A learner who chose not to be shown to hiring partners."""

    __tablename__ = "hiring_opt_out"

    user_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now)
