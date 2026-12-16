from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from pydantic import BaseModel, Field

from app.accounts import mailer
from app.accounts.auth import (
    COOKIE,
    CurrentUser,
    account_payload,
    check_password,
    client_ip,
    hash_password,
    needs_rehash,
    normalize_email,
    optional_user,
    require_account,
    verify_password,
)
from app.accounts.store import EmailTaken, Store, get_store, hash_token
from app.config import Settings, get_settings
from app.core.errors import AppError

router = APIRouter(prefix="/api/account", tags=["account"])

FAILURE_WINDOW = 900  # 15 minutes
MAX_EMAIL_FAILURES = 5
MAX_IP_FAILURES = 20
MAX_REGISTRATIONS = 5  # per address per hour
MAX_FORGOT_PER_IP = 10  # per hour
MAX_FORGOT_PER_EMAIL = 3  # per hour
MAX_RESENDS = 3  # per account per hour
MAX_TOKEN_FAILURES = 20  # per address per 15 minutes
VERIFY_SECONDS = 24 * 3600
RESET_SECONDS = 3600


def registration_open(settings: Settings) -> bool:
    return bool(getattr(settings, "allow_registration", True))


def _seconds(settings: Settings) -> int:
    return max(1, int(getattr(settings, "session_days", 30))) * 86400


def _secure(settings: Settings) -> bool:
    return str(getattr(settings, "environment", "development")).lower() == "production"


def _site(settings: Settings) -> str:
    return str(getattr(settings, "public_site_url", "http://localhost:3000")).rstrip("/")


def _start_session(response: Response, store: Store, user_id: int, email: str, verified: bool, settings: Settings) -> CurrentUser:
    token, csrf = store.create_session(user_id, _seconds(settings))
    response.set_cookie(
        COOKIE, token, max_age=_seconds(settings), httponly=True, samesite="lax", secure=_secure(settings), path="/"
    )
    return CurrentUser(user_id, email, csrf, verified)


def _queue_verification(tasks: BackgroundTasks, store: Store, settings: Settings, user_id: int, email: str) -> None:
    if not mailer.mail_enabled(settings):
        return
    token = store.create_email_token(user_id, "verify", VERIFY_SECONDS)
    subject, text, html = mailer.verification_message(settings, f"{_site(settings)}/verify-email?token={token}")
    tasks.add_task(mailer.send_safely, settings, email, subject, text, html)


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1000)  # the real length rule is applied when choosing a password


class PasswordChange(BaseModel):
    current: str = Field(max_length=1000)
    new: str = Field(max_length=1000)


class PasswordOnly(BaseModel):
    password: str = Field(max_length=1000)


class TokenBody(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)


class ResetBody(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(max_length=1000)


def _too_many() -> AppError:
    return AppError("too_many_attempts", "Too many failed attempts. Please wait 15 minutes and try again.", 429)


def _bad_link() -> AppError:
    return AppError("invalid_token", "This link is invalid or has expired. Request a new one and try again.", 400)


@router.get("/me")
def me(user: CurrentUser | None = Depends(optional_user), settings: Settings = Depends(get_settings)) -> dict:
    return {"user": account_payload(user, settings) if user else None}


@router.post("/register")
def register(
    body: Credentials,
    request: Request,
    response: Response,
    tasks: BackgroundTasks,
    settings: Settings = Depends(get_settings),
) -> dict:
    if not registration_open(settings):
        raise AppError("registration_closed", "New accounts aren't being created right now.", 403)
    store = get_store(settings)
    ip = client_ip(request)
    if store.auth_count("register", ip, 3600) >= MAX_REGISTRATIONS:
        raise AppError("too_many_attempts", "Too many accounts were created from this connection. Please try again later.", 429)
    store.record_auth("register", ip)
    email = normalize_email(body.email)
    check_password(body.password, email)
    try:
        user_id = store.create_user(email, hash_password(body.password))
    except EmailTaken as exc:
        raise AppError("email_taken", "An account with this email already exists. Sign in instead.", 409) from exc
    user = _start_session(response, store, user_id, email, False, settings)
    _queue_verification(tasks, store, settings, user_id, email)
    return {"user": account_payload(user, settings)}


@router.post("/login")
def login(body: Credentials, request: Request, response: Response, settings: Settings = Depends(get_settings)) -> dict:
    store = get_store(settings)
    ip = client_ip(request)
    try:
        email = normalize_email(body.email)
    except AppError:
        email = ""
    key = email or "invalid"
    if store.auth_count("login_fail_email", key, FAILURE_WINDOW) >= MAX_EMAIL_FAILURES or store.auth_count("login_fail_ip", ip, FAILURE_WINDOW) >= MAX_IP_FAILURES:
        raise _too_many()
    row = store.user_by_email(email) if email else None
    if not verify_password(row["password_hash"] if row else None, body.password) or row is None:
        store.record_auth("login_fail_email", key)
        store.record_auth("login_fail_ip", ip)
        raise AppError("invalid_credentials", "That email and password don't match.", 401)
    store.clear_auth("login_fail_email", key)
    if needs_rehash(row["password_hash"]):
        store.set_password(row["id"], hash_password(body.password))
    old = request.cookies.get(COOKIE)
    if old:
        store.delete_session(hash_token(old))
    user = _start_session(response, store, row["id"], row["email"], row["verified"], settings)
    return {"user": account_payload(user, settings)}


@router.post("/logout")
def logout(request: Request, response: Response, settings: Settings = Depends(get_settings)) -> dict:
    token = request.cookies.get(COOKIE)
    if token:
        get_store(settings).delete_session(hash_token(token))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/verify")
def verify_email(body: TokenBody, request: Request, settings: Settings = Depends(get_settings)) -> dict:
    """Confirms an email address from the link that was emailed. A POST, so link previews can't use the link up."""
    store = get_store(settings)
    ip = client_ip(request)
    if store.auth_count("token_fail", ip, FAILURE_WINDOW) >= MAX_TOKEN_FAILURES:
        raise _too_many()
    user_id = store.use_email_token(body.token, "verify")
    if user_id is None:
        store.record_auth("token_fail", ip)
        raise _bad_link()
    store.mark_verified(user_id)
    return {"ok": True}


@router.post("/resend-verification")
def resend_verification(
    request: Request,
    tasks: BackgroundTasks,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> dict:
    account = require_account(request, user)
    if not mailer.mail_enabled(settings):
        raise AppError("email_unavailable", "Email isn't set up on this server.", 503)
    store = get_store(settings)
    row = store.user_by_id(account.id)
    if row is None or row["verified"]:
        return {"ok": True, "already": True}
    if store.auth_count("resend", str(account.id), 3600) >= MAX_RESENDS:
        raise AppError("too_many_attempts", "You've asked for several emails already. Please wait an hour and check your inbox and spam folder.", 429)
    store.record_auth("resend", str(account.id))
    _queue_verification(tasks, store, settings, account.id, account.email)
    return {"ok": True, "already": False}


@router.post("/forgot")
def forgot_password(body: ForgotBody, request: Request, tasks: BackgroundTasks, settings: Settings = Depends(get_settings)) -> dict:
    """Emails a reset link if the address has an account. The answer is the same either way."""
    if not mailer.mail_enabled(settings):
        raise AppError("email_unavailable", "Password reset by email isn't available on this server.", 503)
    store = get_store(settings)
    ip = client_ip(request)
    if store.auth_count("forgot_ip", ip, 3600) >= MAX_FORGOT_PER_IP:
        raise AppError("too_many_attempts", "Too many requests from this connection. Please try again later.", 429)
    store.record_auth("forgot_ip", ip)
    try:
        email = normalize_email(body.email)
    except AppError:
        return {"ok": True}
    if store.auth_count("forgot_email", email, 3600) >= MAX_FORGOT_PER_EMAIL:
        return {"ok": True}
    store.record_auth("forgot_email", email)
    row = store.user_by_email(email)
    if row is not None:
        token = store.create_email_token(row["id"], "reset", RESET_SECONDS)
        subject, text, html = mailer.reset_message(settings, f"{_site(settings)}/reset-password?token={token}")
        tasks.add_task(mailer.send_safely, settings, email, subject, text, html)
    return {"ok": True}


@router.post("/reset")
def reset_password(body: ResetBody, request: Request, settings: Settings = Depends(get_settings)) -> dict:
    """Sets a new password from an emailed link, signs out every device, and confirms the email address."""
    store = get_store(settings)
    ip = client_ip(request)
    if store.auth_count("token_fail", ip, FAILURE_WINDOW) >= MAX_TOKEN_FAILURES:
        raise _too_many()
    user_id = store.peek_email_token(body.token, "reset")
    row = store.user_by_id(user_id) if user_id is not None else None
    if row is None:
        store.record_auth("token_fail", ip)
        raise _bad_link()
    check_password(body.password, row["email"])  # a weak password leaves the link usable
    if store.use_email_token(body.token, "reset") is None:
        raise _bad_link()
    store.set_password(row["id"], hash_password(body.password))
    store.mark_verified(row["id"])  # they just proved they control the address
    store.delete_user_sessions(row["id"])
    store.clear_auth("login_fail_email", row["email"])
    return {"ok": True}


@router.post("/password")
def change_password(
    body: PasswordChange,
    request: Request,
    response: Response,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> dict:
    account = require_account(request, user)
    store = get_store(settings)
    if store.auth_count("login_fail_email", account.email, FAILURE_WINDOW) >= MAX_EMAIL_FAILURES:
        raise _too_many()
    row = store.user_by_id(account.id)
    if row is None or not verify_password(row["password_hash"], body.current):
        store.record_auth("login_fail_email", account.email)
        raise AppError("invalid_credentials", "Your current password isn't right.", 401)
    check_password(body.new, account.email)
    store.set_password(account.id, hash_password(body.new))
    store.delete_user_sessions(account.id)  # every other device is signed out
    fresh = _start_session(response, store, account.id, account.email, row["verified"], settings)
    return {"user": account_payload(fresh, settings)}


@router.post("/delete")
def delete_account(
    body: PasswordOnly,
    request: Request,
    response: Response,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
) -> dict:
    account = require_account(request, user)
    store = get_store(settings)
    if store.auth_count("login_fail_email", account.email, FAILURE_WINDOW) >= MAX_EMAIL_FAILURES:
        raise _too_many()
    row = store.user_by_id(account.id)
    if row is None or not verify_password(row["password_hash"], body.password):
        store.record_auth("login_fail_email", account.email)
        raise AppError("invalid_credentials", "That password isn't right.", 401)
    store.delete_user(account.id)
    response.delete_cookie(COOKIE, path="/")
    return {"deleted": True}