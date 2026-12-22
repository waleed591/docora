import math
import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Callable


@dataclass(frozen=True)
class Rule:
    limit: int
    window_seconds: int


# Limits per client address. Polling is generous because the browser checks a running job every 0.6 seconds.
RULES: dict[str, Rule] = {
    "upload": Rule(60, 60),
    "tools": Rule(60, 60),
    "preview": Rule(120, 60),  # live previews redraw while someone adjusts options
    "heavy": Rule(20, 600),  # OCR and Office conversion cost the most CPU
    "convert": Rule(30, 600),  # PDF to Word, Excel and PowerPoint, background removal, flatten, repair, table extraction
    "ai": Rule(30, 600),  # calls that may cost money, on top of each account's own allowance
    "account": Rule(30, 600),  # registration, sign-in, password reset and the emails they send
    "unlock": Rule(10, 600),  # every attempt is a password guess
    "poll": Rule(300, 60),
    "download": Rule(60, 60),
    "thumbnail": Rule(240, 60),  # a result preview asks for up to nine small images at once
    "read": Rule(120, 60),
}

UPLOAD_PATHS = {"/api/uploads", "/api/uploads/locked", "/api/uploads/damaged"}
HEAVY_PATHS = {"/api/tools/ocr-pdf", "/api/tools/image-to-text", "/api/tools/office-to-pdf"}
CONVERT_PATHS = {
    "/api/tools/pdf-to-word",
    "/api/tools/pdf-to-excel",
    "/api/tools/pdf-to-powerpoint",
    "/api/tools/remove-background",
    "/api/tools/flatten-pdf",
    "/api/tools/repair-pdf",
    "/api/tools/extract-tables",
}


def scaled(rule: Rule, multiplier: float) -> Rule:
    """Apply RATE_LIMIT_MULTIPLIER. A limit never drops below 1."""
    return Rule(max(1, round(rule.limit * multiplier)), rule.window_seconds)


def classify(method: str, path: str) -> str | None:
    """Which limit bucket a request counts against, or None if it is not limited."""
    if not path.startswith("/api/"):
        return None  # health check and the interactive docs
    if method in ("GET", "HEAD"):
        if "/thumbnails" in path or "/images" in path or "/text/" in path:
            return "thumbnail"
        if path.endswith("/download") or path.endswith("/preview") or path.endswith("/file"):
            return "download"
        if path.startswith("/api/jobs/"):
            return "poll"
        return "read"
    if method == "POST":
        if path.endswith("/preview"):
            return "preview"
        if path in UPLOAD_PATHS:
            return "upload"
        if path == "/api/tools/unlock-pdf":
            return "unlock"
        if path in HEAVY_PATHS:
            return "heavy"
        if path in CONVERT_PATHS:
            return "convert"
        if path.startswith("/api/tools/ai/"):
            return "ai"
        if path.startswith("/api/account/"):
            return "account"
    return "tools"


def client_ip(scope: dict, trust_proxy: bool) -> str:
    """The address to count a request against.

    X-Forwarded-For is only believed when trust_proxy is on, and then only its last entry,
    which is the one added by the nearest proxy. Earlier entries can be forged by the client.
    """
    if trust_proxy:
        for name, value in reversed(scope.get("headers", [])):
            if name == b"x-forwarded-for":
                last = value.decode("latin-1").split(",")[-1].strip()
                if last:
                    return last[:64]
                break
    client = scope.get("client")
    return str(client[0]) if client else "unknown"


class RateLimiter:
    """Sliding-window limiter kept in memory.

    Rejected attempts are not recorded, so waiting out the delay always works.
    A Redis-backed version can replace this later behind the same hit() method.
    """

    def __init__(self, max_keys: int = 50_000, clock: Callable[[], float] = time.monotonic) -> None:
        self._entries: dict[str, tuple[deque[float], int]] = {}
        self._max_keys = max_keys
        self._clock = clock
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, window_seconds: int) -> int:
        """Record an attempt. Returns 0 if it is allowed, otherwise the seconds to wait."""
        now = self._clock()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                if len(self._entries) >= self._max_keys:
                    self._make_room(now)
                events: deque[float] = deque()
            else:
                events = entry[0]
            self._entries[key] = (events, window_seconds)

            cutoff = now - window_seconds
            while events and events[0] <= cutoff:
                events.popleft()

            if len(events) >= limit:
                oldest_that_matters = events[len(events) - limit]
                return max(1, math.ceil(oldest_that_matters + window_seconds - now))
            events.append(now)
            return 0

    def prune(self) -> int:
        """Forget keys with no recent activity. Returns how many were removed."""
        with self._lock:
            return self._prune_locked(self._clock())

    def _prune_locked(self, now: float) -> int:
        stale = [key for key, (events, window) in self._entries.items() if not events or events[-1] <= now - window]
        for key in stale:
            del self._entries[key]
        return len(stale)

    def _make_room(self, now: float) -> None:
        self._prune_locked(now)
        if len(self._entries) >= self._max_keys:
            drop = max(1, self._max_keys // 10)
            for key in list(self._entries)[:drop]:  # oldest first
                del self._entries[key]

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)