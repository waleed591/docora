import hmac
import re
import unicodedata
from dataclasses import dataclass
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, Request

from app.accounts import mailer
from app.accounts.store import get_store, hash_token
from app.config import Settings, get_settings
from app.core.errors import AppError

COOKIE = "docora_session"

_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash("a password nobody has, only used to keep timing even")
_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
_COMMON = frozenset(
    {"password", "password1", "passw0rd", "12345678", "123456789", "1234567890", "qwertyui", "qwertyuiop", "iloveyou", "letmein123", "11111111", "00000000"}
)


@dataclass(frozen=True)
class CurrentUser:
    id: int
    email: str
    csrf: str
    verified: bool = False


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def needs_rehash(stored_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(stored_hash)
    except InvalidHashError:
        return False


def verify_password(stored_hash: str | None, password: str) -> bool:
    """Checks a password. With no stored hash it still does the same work, so an unknown email isn't quicker to refuse."""
    try:
        _hasher.verify(stored_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return stored_hash is not None


def normalize_email(raw: str) -> str:
    email = unicodedata.normalize("NFKC", raw).strip().lower()
    if len(email) > 254 or not _EMAIL.match(email) or any(ord(ch) < 32 or ord(ch) == 127 for ch in email):
        raise AppError("invalid_email", "Enter a valid email address.", 400)
    return email


def check_password(password: str, email: str) -> None:
    if len(password) < 8:
        raise AppError("invalid_password", "Use at least 8 characters.", 400)
    if len(password) > 128:
        raise AppError("invalid_password", "Use at most 128 characters.", 400)
    if not password.strip():
        raise AppError("invalid_password", "A password can't be only spaces.", 400)
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in password):
        raise AppError("invalid_password", "A password can't contain control characters.", 400)
    lowered = password.lower()
    if lowered in _COMMON or lowered == email or lowered == email.split("@")[0] or len(set(password)) < 3:
        raise AppError("invalid_password", "That password is too easy to guess. Choose a longer or less common one.", 400)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def ai_limits(settings: Any) -> tuple[int, int]:
    """(requests per rolling 24 hours, requests per minute) for each account."""
    return int(getattr(settings, "ai_user_daily_limit", 20)), int(getattr(settings, "ai_user_minute_limit", 5))


def optional_user(request: Request, settings: Settings = Depends(get_settings)) -> CurrentUser | None:
    """The person behind the session cookie, or None."""
    token = request.cookies.get(COOKIE)
    if not token or len(token) > 200:
        return None
    row = get_store(settings).session(hash_token(token))
    return CurrentUser(row["user_id"], row["email"], row["csrf"], row["verified"]) if row else None


def require_account(request: Request, user: CurrentUser | None) -> CurrentUser:
    """Refuses anyone who isn't signed in, and any state-changing request without the right CSRF token."""
    if user is None:
        raise AppError("sign_in_required", "Please sign in to use the AI tools.", 401)
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        sent = request.headers.get("x-csrf-token", "")
        if not hmac.compare_digest(sent.encode("utf-8"), user.csrf.encode("utf-8")):
            raise AppError("csrf_failed", "Your session needs refreshing. Reload the page and try again.", 403)
    return user


def require_verified(user: CurrentUser, settings: Any) -> CurrentUser:
    """When the server can send email, outside-AI tools need a confirmed address. Without email, nobody could confirm one."""
    if mailer.mail_enabled(settings) and not user.verified:
        raise AppError(
            "email_not_verified",
            "Please confirm your email address first. Check your inbox, or resend the email from your account page.",
            403,
        )
    return user


def charge_ai_call(user: CurrentUser, settings: Any) -> None:
    """Uses one of the account's allowances for a call to an outside AI service."""
    daily, minute = ai_limits(settings)
    full = get_store(settings).reserve(user.id, "ai", [(60, minute), (86400, daily)])
    if full == 60:
        raise AppError("ai_rate_limit", "You're sending AI requests too quickly. Wait a minute and try again.", 429)
    if full == 86400:
        raise AppError("ai_user_limit", f"You've used your {daily} AI requests for the last 24 hours. Please try again later.", 429)


def account_payload(user: CurrentUser, settings: Any) -> dict:
    daily, minute = ai_limits(settings)
    used = get_store(settings).usage_count(user.id, "ai", 86400)
    return {
        "email": user.email,
        "csrf": user.csrf,
        "verified": user.verified,
        "email_required": mailer.mail_enabled(settings),
        "usage": {"ai_used": used, "ai_limit": daily, "ai_minute_limit": minute},
    }