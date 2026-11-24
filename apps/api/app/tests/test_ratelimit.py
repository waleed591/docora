import pytest

from app.core.ratelimit import RULES, Rule, RateLimiter, classify, client_ip, scaled


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_allows_up_to_the_limit_then_blocks():
    limiter = RateLimiter(clock=Clock())
    assert [limiter.hit("a", 3, 60) for _ in range(3)] == [0, 0, 0]
    assert limiter.hit("a", 3, 60) == 60


def test_the_window_slides():
    clock = Clock()
    limiter = RateLimiter(clock=clock)
    for _ in range(3):
        limiter.hit("a", 3, 60)
    clock.now = 1030.0
    assert limiter.hit("a", 3, 60) == 30
    clock.now = 1060.0
    assert limiter.hit("a", 3, 60) == 0


def test_rejected_attempts_are_not_recorded():
    clock = Clock()
    limiter = RateLimiter(clock=clock)
    for _ in range(3):
        limiter.hit("a", 3, 60)
    clock.now = 1001.0
    for _ in range(5):
        assert limiter.hit("a", 3, 60) > 0
    clock.now = 1060.0
    assert limiter.hit("a", 3, 60) == 0  # waiting out the delay works


def test_keys_are_independent():
    limiter = RateLimiter(clock=Clock())
    assert limiter.hit("a", 1, 60) == 0
    assert limiter.hit("a", 1, 60) > 0
    assert limiter.hit("b", 1, 60) == 0


def test_prune_removes_idle_keys():
    clock = Clock()
    limiter = RateLimiter(clock=clock)
    limiter.hit("a", 1, 60)
    limiter.hit("b", 1, 60)
    clock.now += 61
    assert limiter.prune() == 2
    assert len(limiter) == 0


def test_the_number_of_tracked_keys_is_bounded():
    limiter = RateLimiter(max_keys=5, clock=Clock())
    for number in range(30):
        limiter.hit(f"key-{number}", 1, 60)
    assert len(limiter) <= 5


def test_scaled_limits():
    assert scaled(Rule(60, 60), 0.05) == Rule(3, 60)
    assert scaled(Rule(60, 60), 0.001) == Rule(1, 60)
    assert scaled(Rule(60, 60), 2) == Rule(120, 60)


@pytest.mark.parametrize(
    ("method", "path", "bucket"),
    [
        ("POST", "/api/uploads", "upload"),
        ("POST", "/api/uploads/locked", "upload"),
        ("POST", "/api/tools/unlock-pdf", "unlock"),
        ("POST", "/api/tools/ocr-pdf", "heavy"),
        ("POST", "/api/tools/image-to-text", "heavy"),
        ("POST", "/api/tools/office-to-pdf", "heavy"),
        ("POST", "/api/tools/merge-pdf", "tools"),
        ("GET", "/api/jobs/abc", "poll"),
        ("GET", "/api/jobs/abc/download", "download"),
        ("GET", "/api/jobs/abc/preview", "download"),
        ("GET", "/api/jobs/abc/thumbnails", "thumbnail"),
        ("GET", "/api/jobs/abc/thumbnails/1", "thumbnail"),
        ("GET", "/api/jobs/abc/images", "thumbnail"),
        ("GET", "/api/jobs/abc/images/0", "thumbnail"),
        ("GET", "/api/jobs/abc/text/1", "thumbnail"),
        ("GET", "/api/tools/office-info/abc", "read"),
        ("POST", "/api/tools/watermark-pdf/preview", "preview"),
        ("POST", "/api/tools/page-numbers/preview", "preview"),
        ("GET", "/api/tools/ocr-languages", "read"),
        ("GET", "/api/tools/pdf-metadata/abc", "read"),
        ("GET", "/health", None),
        ("GET", "/docs", None),
    ],
)
def test_requests_are_sorted_into_buckets(method, path, bucket):
    assert classify(method, path) == bucket
    if bucket is not None:
        assert bucket in RULES


def test_the_forwarded_header_is_ignored_unless_trusted():
    scope = {"client": ("10.0.0.1", 5000), "headers": [(b"x-forwarded-for", b"6.6.6.6")]}
    assert client_ip(scope, trust_proxy=False) == "10.0.0.1"


def test_only_the_last_forwarded_entry_is_believed_when_trusted():
    scope = {
        "client": ("10.0.0.1", 5000),
        "headers": [(b"x-forwarded-for", b"6.6.6.6, 198.51.100.1")],
    }
    assert client_ip(scope, trust_proxy=True) == "198.51.100.1"


def test_missing_information_falls_back_safely():
    assert client_ip({"client": ("10.0.0.1", 5000), "headers": []}, trust_proxy=True) == "10.0.0.1"
    assert client_ip({"headers": []}, trust_proxy=False) == "unknown"