"""Request-level protections: size limits, rate limits and security headers.

These are plain ASGI middleware, so they run before FastAPI reads a request body. That matters:
FastAPI parses an uploaded form (writing it to temporary disk) before any route code runs,
so limits applied inside routes would come too late.
"""

import logging
from typing import Callable

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Settings
from app.core.ratelimit import RULES, UPLOAD_PATHS, RateLimiter, classify, client_ip, scaled

logger = logging.getLogger("docora.security")

MULTIPART_OVERHEAD = 1024 * 1024  # form boundaries and field headers around an uploaded file
JSON_BODY_LIMIT = 1024 * 1024
BODYLESS_METHODS = {"GET", "HEAD", "OPTIONS"}


def _error(status: int, code: str, message: str, headers: dict[str, str] | None = None) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status, headers=headers)


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        is_api = scope["path"].startswith("/api/")

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                if is_api:
                    # Nothing from the API is meant to be cached, framed, or run as a page.
                    headers["Cache-Control"] = "no-store"
                    headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; sandbox"
            await send(message)

        await self.app(scope, receive, send_with_headers)


class RateLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        get_settings: Callable[[], Settings],
        get_limiter: Callable[[], RateLimiter],
    ) -> None:
        self.app = app
        self.get_settings = get_settings
        self.get_limiter = get_limiter

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] == "OPTIONS":
            await self.app(scope, receive, send)
            return

        settings = self.get_settings()
        if settings.rate_limit_enabled:
            bucket = classify(scope["method"], scope["path"])
            if bucket is not None:
                rule = scaled(RULES[bucket], settings.rate_limit_multiplier)
                ip = client_ip(scope, settings.trust_proxy_headers)
                wait = self.get_limiter().hit(f"{bucket}:{ip}", rule.limit, rule.window_seconds)
                if wait:
                    logger.warning("Rate limit reached for bucket %s", bucket)  # the address is deliberately not logged
                    plural = "" if wait == 1 else "s"
                    response = _error(
                        429,
                        "rate_limited",
                        f"Too many requests. Please wait {wait} second{plural} and try again.",
                        {"Retry-After": str(wait)},
                    )
                    await response(scope, receive, send)
                    return

        await self.app(scope, receive, send)


class _BodyTooLarge(Exception):
    pass


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, get_settings: Callable[[], Settings]) -> None:
        self.app = app
        self.get_settings = get_settings

    def _limit(self, path: str, settings: Settings) -> int:
        if path in UPLOAD_PATHS:
            return settings.max_upload_bytes + MULTIPART_OVERHEAD
        return JSON_BODY_LIMIT

    def _too_large(self, path: str, settings: Settings) -> JSONResponse:
        if path in UPLOAD_PATHS:
            return _error(413, "file_too_large", f"This file is larger than the {settings.max_upload_mb} MB limit.")
        return _error(413, "request_too_large", "This request is too large.")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] in BODYLESS_METHODS:
            await self.app(scope, receive, send)
            return

        settings = self.get_settings()
        path = scope["path"]
        limit = self._limit(path, settings)
        response = self._too_large(path, settings)

        declared = Headers(scope=scope).get("content-length")
        if declared and declared.isdigit() and int(declared) > limit:
            await response(scope, receive, send)
            return

        # The declared length can be missing or false, so the bytes actually received are counted too.
        state = {"received": 0, "exceeded": False, "replaced": False}

        async def counting_receive() -> Message:
            message = await receive()
            if message["type"] == "http.request" and not state["exceeded"]:
                state["received"] += len(message.get("body", b""))
                if state["received"] > limit:
                    state["exceeded"] = True
                    raise _BodyTooLarge()
            return message

        async def guarded_send(message: Message) -> None:
            if state["exceeded"]:
                # FastAPI turns a failed body read into its own 400. Replace whatever it sends with our 413.
                if not state["replaced"]:
                    state["replaced"] = True
                    await response(scope, receive, send)
                return
            await send(message)

        try:
            await self.app(scope, counting_receive, guarded_send)
        except _BodyTooLarge:
            if not state["replaced"]:
                state["replaced"] = True
                await response(scope, receive, send)