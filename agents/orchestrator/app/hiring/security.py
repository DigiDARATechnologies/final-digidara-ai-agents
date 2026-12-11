"""Session tokens for hiring partners.

Signed with a key derived from JWT_SECRET for this purpose only, so a partner
token never verifies as a learner token (auth/security.py) and a learner
token never verifies here."""
import hashlib
import os
import time

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth.security import JWT_ALGORITHM, JWT_SECRET

_KEY = hashlib.sha256(f"{JWT_SECRET}:hiring-partner-session".encode()).hexdigest()
TOKEN_TYPE = "hiring_partner"
EXPIRES_MINUTES = int(os.environ.get("HIRING_JWT_EXPIRES_MINUTES", str(60 * 24)))

_bearer = HTTPBearer(auto_error=False)
_EXPIRED = "Your session has ended. Please log in again."


def create_token(partner_id: str, session_version: int = 0) -> str:
    now = int(time.time())
    payload = {"sub": partner_id, "sv": session_version, "typ": TOKEN_TYPE, "iat": now, "exp": now + EXPIRES_MINUTES * 60}
    return jwt.encode(payload, _KEY, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> tuple[str, int]:
    try:
        payload = jwt.decode(token, _KEY, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, _EXPIRED) from exc
    if payload.get("typ") != TOKEN_TYPE or not payload.get("sub"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, _EXPIRED)
    return str(payload["sub"]), int(payload.get("sv", 0))


def current_partner_id(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> str:
    """The signed-in, active partner's id; anything else is refused."""
    from app import db
    from app.hiring.models import HiringPartner

    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please log in.")
    partner_id, version = decode_token(credentials.credentials)
    session = db.get_session()
    try:
        partner = session.get(HiringPartner, partner_id)
        if partner is None or int(partner.session_version or 0) != version:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, _EXPIRED)
        if partner.status != "active":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This partner account is paused. Please contact SkillDARA.")
        return partner_id
    finally:
        session.close()
