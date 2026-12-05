"""Demo staff and students for one organization, for showing its dashboards.

Finds the organization through its owner's or admin's email and adds, under
it, demo staff logins (each with a join code for their class and a student
list) and demo students who joined with those codes, with a target role,
agent levels, a readiness result and a month of agent activity -- so the
Overview, Students, Leaderboard, Student list, Join codes and Staff pages
have something to show. Nothing real is changed.

Every demo account's email ends in DEMO_DOMAIN, which is how --remove finds
exactly what this script added (and nothing else) and deletes it again.

Run inside the orchestrator container:
    python -m app.organizations.demo_seed --admin-email someone@example.com
    python -m app.organizations.demo_seed --admin-email someone@example.com --remove
Options: --staff N (default 3), --students-per-staff N (default 10),
--password P (the demo logins' password; one is generated if left out).
"""
from __future__ import annotations

import argparse
import random
import secrets
import sys
from datetime import datetime, timedelta

from app import db
from app.auth.security import hash_password
from app.learner import levels as level_rules
from app.models import (
    AgentLevel,
    LearnerProfile,
    Organization,
    OrganizationMember,
    OrgJoinCode,
    OrgRosterEntry,
    ReadinessSnapshot,
    TokenUsageEvent,
    User,
)
from app.organizations.service import unique_join_code
from app.readiness.service import AREAS

DEMO_DOMAIN = "demo.skilldara.test"

FIRST = ["Aarav", "Diya", "Karthik", "Meera", "Rahul", "Ananya", "Vikram", "Lakshmi", "Arjun", "Priya", "Surya",
         "Kavya", "Naveen", "Divya", "Harish", "Sneha", "Gokul", "Nithya", "Ashwin", "Pooja", "Bala", "Keerthana",
         "Sanjay", "Harini", "Vishnu", "Janani", "Rohit", "Swathi", "Manoj", "Deepika"]
LAST = ["Kumar", "Raman", "Iyer", "Natarajan", "Srinivasan", "Krishnan", "Subramanian", "Rao", "Menon", "Pillai"]
STAFF_NAMES = ["Dr. Senthil Kumar", "Prof. Revathi", "Mr. Arun Prakash", "Ms. Gayathri", "Dr. Muthu", "Prof. Anitha"]
CLASSES = [("CSE", "3rd year", "A"), ("ECE", "3rd year", "B"), ("IT", "4th year", "A"),
           ("MECH", "2nd year", "A"), ("AI & DS", "3rd year", "A"), ("EEE", "4th year", "B")]
ROLES = [("data analyst", ["sql", "excel", "python", "power bi"]),
         ("full stack developer", ["javascript", "react", "python", "sql"]),
         ("ai engineer", ["python", "machine learning", "llm"]),
         ("software engineer", ["java", "data structures", "sql"])]
AGENT_ACTIONS = {"codeforge_agent": "submit_problem", "aptitude_agent": "create_test", "mock_interview_agent": "submit_answer",
                 "communication_agent": "speaking_start", "resume_builder_agent": "generate_resume",
                 "capstone_project_agent": "ask_project_question", "certificate_agent": "start_exam"}


class SeedError(Exception):
    pass


def _organization(session, admin_email: str) -> Organization:
    user = session.query(User).filter(User.email == admin_email.strip().lower()).first()
    if user is None:
        raise SeedError(f"No account with the email {admin_email}.")
    member = session.query(OrganizationMember).filter_by(user_id=user.id).first()
    if member is None or member.role not in ("owner", "admin"):
        raise SeedError(f"{admin_email} is not the owner or an admin of an organization.")
    return session.get(Organization, member.organization_id)


def _demo_users(session, org_id: str) -> list[User]:
    """This organization's demo accounts (and only demo ones)."""
    return (session.query(User).join(OrganizationMember, OrganizationMember.user_id == User.id)
            .filter(OrganizationMember.organization_id == org_id, User.email.like(f"%@{DEMO_DOMAIN}")).all())


def _area(agent: str, label: str, weight: int, level: str, score: float, active_at: datetime, count: int) -> dict:
    return {"agent_name": agent, "label": label, "weight": weight, "level": level,
            "leveled": agent not in level_rules.UNLEVELED_AGENTS, "status": "assessed", "score": score,
            "activity_count": count, "last_activity_at": active_at.isoformat(), "strengths": [], "gaps": [], "metrics": {}}


def seed(admin_email: str, staff_count: int = 3, students_per_staff: int = 10, password: str | None = None) -> dict:
    password = password or secrets.token_urlsafe(9)
    rng = random.Random(42)
    now = datetime.utcnow().replace(microsecond=0)
    session = db.get_session()
    try:
        org = _organization(session, admin_email)
        tag = "".join(ch for ch in (org.slug or org.name).lower() if ch.isalnum())[:16] or "org"
        password_hash = hash_password(password)
        created = {"staff": 0, "students": 0}
        for s in range(staff_count):
            email = f"staff{s + 1}.{tag}@{DEMO_DOMAIN}"
            staff = session.query(User).filter_by(email=email).first()
            if staff is None:
                staff = User(name=STAFF_NAMES[s % len(STAFF_NAMES)], email=email, password_hash=password_hash,
                             email_verified=True, consent_accepted_at=now)
                session.add(staff)
                session.flush()
                session.add(OrganizationMember(organization_id=org.id, user_id=staff.id, role="staff", progress_shared_at=now))
                created["staff"] += 1
            department, year, section = CLASSES[s % len(CLASSES)]
            code = session.query(OrgJoinCode).filter_by(organization_id=org.id, created_by=staff.id).first()
            if code is None:
                code = OrgJoinCode(organization_id=org.id, code=unique_join_code(session), created_by=staff.id,
                                   label=f"{department} {year} {section}", department=department, year=year, section=section)
                session.add(code)
                session.flush()
            for n in range(students_per_staff):
                email = f"student{s + 1}-{n + 1}.{tag}@{DEMO_DOMAIN}"
                if session.query(User).filter_by(email=email).first() is not None:
                    continue
                name = f"{FIRST[(s * students_per_staff + n) % len(FIRST)]} {LAST[(s + n) % len(LAST)]}"
                joined = now - timedelta(days=rng.randint(10, 60))
                signed_in = rng.random() > 0.1
                student = User(name=name, email=email, password_hash=password_hash, email_verified=True,
                               mobile=f"9{rng.randint(100000000, 999999999)}", created_at=joined,
                               consent_accepted_at=joined if signed_in else None)
                session.add(student)
                session.flush()
                session.add(OrgRosterEntry(organization_id=org.id, email=email, name=name, mobile=student.mobile, uploaded_by=staff.id))
                session.add(OrganizationMember(organization_id=org.id, user_id=student.id, role="member", progress_shared_at=joined,
                                               department=department, year=year, section=section, join_code_id=code.id,
                                               created_at=joined))
                created["students"] += 1
                if not signed_in:
                    continue
                role, skills = ROLES[(s + n) % len(ROLES)]
                session.add(LearnerProfile(user_id=student.id, target_role=role, degree="B.E", skills=skills,
                                           experience="fresher", onboarding_completed_at=joined))
                strength = rng.uniform(0.25, 0.95)       # how far along this student is
                areas = []
                for agent, label, weight in AREAS:
                    level = level_rules.LEVELS[min(3, int(strength * 4 * rng.uniform(0.7, 1.1)))]
                    if agent in level_rules.LEVELED_AGENTS and agent not in level_rules.UNLEVELED_AGENTS:
                        session.add(AgentLevel(user_id=student.id, agent_name=agent, level=level, source="placement"))
                    if rng.random() < 0.15 + (1 - strength) * 0.25:
                        continue                          # not tried this agent yet
                    score = round(min(100, max(5, strength * 100 + rng.uniform(-18, 12))), 1)
                    count = rng.randint(1, 25)
                    last = now - timedelta(days=rng.randint(0, 20), hours=rng.randint(0, 23))
                    areas.append(_area(agent, label, weight, level, score, last, count))
                    for _ in range(count):
                        session.add(TokenUsageEvent(user_id=student.id, agent_name=agent, action=AGENT_ACTIONS.get(agent, "chat"),
                                                    tokens=rng.randint(1500, 9000), organization_id=org.id,
                                                    created_at=now - timedelta(days=rng.randint(0, 29), minutes=rng.randint(0, 1439))))
                session.add(ReadinessSnapshot(user_id=student.id, areas={"areas": areas}, role_key="", computed_at=now))
        session.commit()
        return {"organization": org.name, "password": password, **created,
                "logins": [f"staff{s + 1}.{tag}@{DEMO_DOMAIN}" for s in range(staff_count)]}
    finally:
        session.close()


def remove(admin_email: str) -> dict:
    """Deletes this organization's demo accounts and everything they made."""
    session = db.get_session()
    try:
        org = _organization(session, admin_email)
        users = _demo_users(session, org.id)
        ids = [u.id for u in users]
        emails = [u.email for u in users]
        if ids:
            session.query(TokenUsageEvent).filter(TokenUsageEvent.user_id.in_(ids)).delete(synchronize_session=False)
            session.query(ReadinessSnapshot).filter(ReadinessSnapshot.user_id.in_(ids)).delete(synchronize_session=False)
            session.query(AgentLevel).filter(AgentLevel.user_id.in_(ids)).delete(synchronize_session=False)
            session.query(LearnerProfile).filter(LearnerProfile.user_id.in_(ids)).delete(synchronize_session=False)
            session.query(OrgRosterEntry).filter(OrgRosterEntry.organization_id == org.id, OrgRosterEntry.email.in_(emails)).delete(synchronize_session=False)
            session.query(OrgJoinCode).filter(OrgJoinCode.organization_id == org.id, OrgJoinCode.created_by.in_(ids)).delete(synchronize_session=False)
            session.query(OrganizationMember).filter(OrganizationMember.user_id.in_(ids)).delete(synchronize_session=False)
            session.query(User).filter(User.id.in_(ids)).delete(synchronize_session=False)
        session.commit()
        return {"organization": org.name, "removed_accounts": len(ids)}
    finally:
        session.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Add (or --remove) demo staff and students for an organization.")
    parser.add_argument("--admin-email", required=True, help="the organization owner's or admin's email")
    parser.add_argument("--staff", type=int, default=3)
    parser.add_argument("--students-per-staff", type=int, default=10)
    parser.add_argument("--password", default=None, help="password for every demo login (generated if left out)")
    parser.add_argument("--remove", action="store_true", help="delete this organization's demo accounts instead")
    args = parser.parse_args(argv)
    try:
        if args.remove:
            result = remove(args.admin_email)
            print(f"Removed {result['removed_accounts']} demo accounts from {result['organization']}.")
            return 0
        result = seed(args.admin_email, max(1, min(args.staff, 6)), max(1, min(args.students_per_staff, 50)), args.password)
    except SeedError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Added {result['staff']} staff and {result['students']} students to {result['organization']}.")
    print("Demo staff logins (password for all demo accounts: " + result["password"] + "):")
    for login in result["logins"]:
        print("  " + login)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
