"""Create or update one email-and-password account that is already email-verified,
for an app-store reviewer (for example Google Play) to sign in without a code.

Standalone: run by an operator, never imported by the app. Nothing secret is in
this file: the email and password come from environment variables or a prompt,
and only "done" is printed.

Run inside the orchestrator container (it already has the database settings):

    docker compose exec orchestrator python scripts/create_reviewer_account.py

It asks for the email and password (the password is not echoed). Without a
terminal, set REVIEWER_EMAIL and REVIEWER_PASSWORD in the container's
environment instead. Optional: REVIEWER_NAME (default "App Review"),
REVIEWER_COINS (default: the normal signup amount, at most 100).

What it does:
- New email: creates a normal learner account (never an admin), already
  verified, with REVIEWER_COINS coins. No consent is recorded: like any account
  without one, the app asks the reviewer to accept the Terms and Privacy Policy
  at first sign-in.
- Existing email: sets the new password, marks the email verified, signs out
  its other sessions and tops its own coins up to REVIEWER_COINS (never lowers
  them). Refuses platform admin accounts.

Remove the account later from the admin panel (Users -> the account -> Delete),
or by signing in as it and using Settings -> Privacy & data -> Delete My Account.
"""
from __future__ import annotations

import getpass
import os
import sys
from pathlib import Path

# Import the app from the orchestrator folder (/app in the container), wherever this runs from.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

MAX_COINS = 100
MIN_PASSWORD_LENGTH = 8  # the same minimum as sign-up (app/auth/schemas.py SignupRequest)


class ReviewerAccountError(Exception):
    """A problem to report in one line, never containing the password."""


def read_settings(environ=os.environ, ask=input, ask_secret=getpass.getpass, interactive=None) -> dict:
    """Email, password, name and coins from the environment, or a prompt for what is missing."""
    from app.billing.plans import FREE_SIGNUP_POINTS

    if interactive is None:
        interactive = sys.stdin.isatty()
    email = (environ.get("REVIEWER_EMAIL") or "").strip()
    password = environ.get("REVIEWER_PASSWORD") or ""
    if not email and interactive:
        email = ask("Reviewer email: ").strip()
    if not password and interactive:
        password = ask_secret("Reviewer password: ")
        if password != ask_secret("Same password again: "):
            raise ReviewerAccountError("The two passwords are different. Nothing was changed.")
    if not email or not password:
        raise ReviewerAccountError("Set REVIEWER_EMAIL and REVIEWER_PASSWORD, or run in a terminal to be asked.")

    email = email.lower()
    local, _, domain = email.partition("@")
    if not local or "." not in domain or len(email) > 255:
        raise ReviewerAccountError("That email address does not look right. Nothing was changed.")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ReviewerAccountError(f"The password must be at least {MIN_PASSWORD_LENGTH} characters. Nothing was changed.")

    raw_coins = (environ.get("REVIEWER_COINS") or "").strip()
    try:
        coins = int(raw_coins) if raw_coins else int(FREE_SIGNUP_POINTS)
    except ValueError as exc:
        raise ReviewerAccountError("REVIEWER_COINS must be a whole number. Nothing was changed.") from exc
    if not 0 <= coins <= MAX_COINS:
        raise ReviewerAccountError(f"REVIEWER_COINS must be between 0 and {MAX_COINS}. Nothing was changed.")

    name = (environ.get("REVIEWER_NAME") or "App Review").strip()[:255] or "App Review"
    return {"email": email, "password": password, "name": name, "coins": coins}


def create_or_update(email: str, password: str, name: str, coins: int) -> str:
    """Create the verified account, or update the existing one. Returns "created" or "updated"."""
    from app import db
    from app.auth.security import hash_password
    from app.billing.plans import FREE_TOKENS_PER_POINT
    from app.models import User

    tokens = int(coins * FREE_TOKENS_PER_POINT)
    session = db.get_session()
    try:
        user = session.query(User).filter_by(email=email).with_for_update().first()
        if user is None:
            session.add(User(
                name=name,
                email=email,
                password_hash=hash_password(password),
                email_verified=True,
                is_admin=False,
                token_balance=tokens,
                tokens_per_point=FREE_TOKENS_PER_POINT,
            ))
            result = "created"
        else:
            if user.is_admin:
                raise ReviewerAccountError("That email belongs to a platform admin account. Nothing was changed.")
            user.password_hash = hash_password(password)
            user.email_verified = True
            user.email_code_hash = None
            user.email_code_expires_at = None
            user.email_code_attempts = 0
            # A new password signs out the account's other sessions, as a password reset does.
            user.session_version = (user.session_version or 0) + 1
            rate = user.tokens_per_point or FREE_TOKENS_PER_POINT
            user.token_balance = max(user.token_balance or 0, int(coins * rate))
            result = "updated"
        session.commit()
        return result
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def main() -> int:
    try:
        settings = read_settings()
        create_or_update(**settings)
    except ReviewerAccountError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("Stopped. Nothing was changed.", file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001 - a database error's text can hold the email or password hash
        print(f"Could not save the account ({type(exc).__name__}). Nothing was changed.", file=sys.stderr)
        return 1
    print("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
