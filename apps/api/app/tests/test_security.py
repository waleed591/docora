import asyncio
import time
from types import SimpleNamespace

from app.config import get_settings
from app.core.middleware import BodySizeLimitMiddleware
from app.jobs.manager import JobManager


def enable_limits(settings, multiplier: float) -> None:
    settings.rate_limit_enabled = True
    settings.rate_limit_multiplier = multiplier  # an upload limit of 60 becomes 3 at 0.05


def post_pdf(client, data: bytes, headers: dict | None = None):
    return client.post(
        "/api/uploads",
        files={"file": ("a.pdf", data, "application/pdf")},
        headers=headers or {},
    )


def use_up_uploads(client, data: bytes, headers: dict | None = None) -> None:
    for _ in range(3):
        assert post_pdf(client, data, headers).status_code == 201


# ---------- rate limiting ----------


def test_uploads_are_rate_limited(client, settings, make_pdf):
    enable_limits(settings, 0.05)
    data = make_pdf()
    use_up_uploads(client, data)

    blocked = post_pdf(client, data)
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limited"
    assert int(blocked.headers["retry-after"]) >= 1


def test_buckets_are_independent(client, settings, make_pdf):
    enable_limits(settings, 0.05)
    data = make_pdf()
    use_up_uploads(client, data)
    assert post_pdf(client, data).status_code == 429

    assert client.get("/api/jobs/" + "0" * 32).status_code == 404  # polling has its own allowance
    assert client.get("/health").status_code == 200  # the health check is never limited


def test_the_forwarded_header_is_ignored_unless_trusted(client, settings, make_pdf):
    enable_limits(settings, 0.05)
    data = make_pdf()
    use_up_uploads(client, data)
    spoofed = post_pdf(client, data, {"X-Forwarded-For": "203.0.113.7"})
    assert spoofed.status_code == 429


def test_the_forwarded_header_is_used_when_trusted(client, settings, make_pdf):
    enable_limits(settings, 0.05)
    settings.trust_proxy_headers = True
    data = make_pdf()
    use_up_uploads(client, data, {"X-Forwarded-For": "198.51.100.1"})

    assert post_pdf(client, data, {"X-Forwarded-For": "198.51.100.1"}).status_code == 429
    assert post_pdf(client, data, {"X-Forwarded-For": "198.51.100.2"}).status_code == 201
    # a forged first entry changes nothing, because only the proxy's own entry (the last) counts
    assert post_pdf(client, data, {"X-Forwarded-For": "6.6.6.6, 198.51.100.1"}).status_code == 429


def test_unlock_attempts_are_limited_hard(client, settings):
    enable_limits(settings, 0.05)  # the Unlock limit becomes 1 per window
    body = {"file_id": "0" * 32, "password": "guess"}
    assert client.post("/api/tools/unlock-pdf", json=body).status_code == 404
    second = client.post("/api/tools/unlock-pdf", json=body)
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "rate_limited"


def test_limits_can_be_switched_off(client, make_pdf):
    data = make_pdf()
    for _ in range(8):
        assert post_pdf(client, data).status_code == 201


def test_rate_limit_responses_carry_cors_headers(client, settings, make_pdf):
    enable_limits(settings, 0.05)
    origin = get_settings().cors_origin_list[0]
    data = make_pdf()
    use_up_uploads(client, data)

    blocked = post_pdf(client, data, {"Origin": origin})
    assert blocked.status_code == 429
    assert blocked.headers["access-control-allow-origin"] == origin
    assert "retry-after" in blocked.headers["access-control-expose-headers"].lower()


# ---------- headers ----------


def test_security_headers_are_on_every_response(client):
    response = client.get("/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"


def test_api_responses_are_not_cacheable_and_locked_down(client):
    response = client.get("/api/jobs/" + "0" * 32)
    assert response.status_code == 404
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["content-security-policy"].startswith("default-src 'none'")


def test_results_download_as_attachments(client, make_pdf):
    source = client.post("/api/uploads", files={"file": ("a.pdf", make_pdf(), "application/pdf")}).json()
    job_id = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": 90}).json()["id"]

    deadline = time.time() + 20
    while client.get(f"/api/jobs/{job_id}").json()["status"] != "succeeded":
        assert time.time() < deadline, "job did not finish in time"
        time.sleep(0.05)

    response = client.get(f"/api/jobs/{job_id}/download")
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith("attachment")
    assert response.headers["x-content-type-options"] == "nosniff"


# ---------- request size ----------


def test_a_huge_upload_is_refused_before_it_is_read(client):
    # The test settings allow 1 MB uploads, so the hard cap is 2 MB including form overhead.
    body = b"%PDF-" + b"0" * (3 * 1024 * 1024)
    response = client.post("/api/uploads", files={"file": ("big.pdf", body, "application/pdf")})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_oversized_json_is_refused(client):
    body = b'{"file_ids": "' + b"x" * (1024 * 1024 + 10) + b'"}'
    response = client.post("/api/tools/merge-pdf", content=body, headers={"Content-Type": "application/json"})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "request_too_large"


def run_asgi(app, chunks: list[bytes]) -> list[dict]:
    """Drive an ASGI app directly, sending the body in chunks with no Content-Length header."""
    sent: list[dict] = []
    queue = [
        {"type": "http.request", "body": chunk, "more_body": index < len(chunks) - 1}
        for index, chunk in enumerate(chunks)
    ]

    async def receive():
        return queue.pop(0) if queue else {"type": "http.disconnect"}

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": "/api/uploads", "headers": []}
    asyncio.run(app(scope, receive, send))
    return sent


def statuses(sent: list[dict]) -> list[int]:
    return [m["status"] for m in sent if m["type"] == "http.response.start"]


async def reading_app(scope, receive, send):
    while True:
        message = await receive()
        if not message.get("more_body"):
            break
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"ok"})


async def swallowing_app(scope, receive, send):
    """Behaves like FastAPI, which turns a failed body read into its own 400."""
    try:
        while True:
            message = await receive()
            if not message.get("more_body"):
                break
    except Exception:
        await send({"type": "http.response.start", "status": 400, "headers": []})
        await send({"type": "http.response.body", "body": b"bad body"})
        return
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"ok"})


STUB_SETTINGS = SimpleNamespace(max_upload_bytes=100, max_upload_mb=1)
TWO_BIG_CHUNKS = [b"a" * 600_000, b"a" * 600_000]  # more than the 1 MB overhead allowance plus 100 bytes


def test_a_streamed_body_over_the_limit_is_refused():
    app = BodySizeLimitMiddleware(reading_app, get_settings=lambda: STUB_SETTINGS)
    assert statuses(run_asgi(app, TWO_BIG_CHUNKS)) == [413]


def test_a_streamed_body_is_refused_even_if_the_app_swallows_the_error():
    app = BodySizeLimitMiddleware(swallowing_app, get_settings=lambda: STUB_SETTINGS)
    assert statuses(run_asgi(app, TWO_BIG_CHUNKS)) == [413]


def test_a_streamed_body_within_the_limit_passes():
    app = BodySizeLimitMiddleware(reading_app, get_settings=lambda: STUB_SETTINGS)
    assert statuses(run_asgi(app, [b"a" * 50, b"a" * 40])) == [200]


# ---------- capacity ----------


def test_uploads_are_refused_when_storage_is_full(client, settings, make_pdf):
    settings.max_storage_mb = 0
    response = post_pdf(client, make_pdf())
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "storage_full"
    assert response.headers["retry-after"] == "60"


def test_a_busy_server_answers_503_with_retry_after(client, make_pdf):
    from app.deps import get_job_manager
    from app.main import app

    source = client.post("/api/uploads", files={"file": ("a.pdf", make_pdf(), "application/pdf")}).json()

    busy = JobManager(max_pending=0)  # refuses every job
    app.dependency_overrides[get_job_manager] = lambda: busy
    try:
        response = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": 90})
    finally:
        busy.shutdown()

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "server_busy"
    assert response.headers["retry-after"] == "30"