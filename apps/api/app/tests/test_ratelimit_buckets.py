from app.core.ratelimit import RULES, classify


def test_the_cpu_heavy_converters_share_their_own_bucket():
    for slug in ("pdf-to-word", "pdf-to-excel", "pdf-to-powerpoint", "remove-background", "flatten-pdf", "repair-pdf", "extract-tables"):
        assert classify("POST", f"/api/tools/{slug}") == "convert", slug


def test_ai_and_account_routes_have_their_own_buckets():
    for slug in ("summarize", "chat", "extract", "translate"):
        assert classify("POST", f"/api/tools/ai/{slug}") == "ai", slug
    for slug in ("register", "login", "forgot", "reset", "verify", "password"):
        assert classify("POST", f"/api/account/{slug}") == "account", slug
    assert classify("GET", "/api/tools/ai/info") == "read"
    assert classify("GET", "/api/account/me") == "read"


def test_the_damaged_file_upload_counts_as_an_upload():
    assert classify("POST", "/api/uploads/damaged") == "upload"


def test_existing_buckets_are_unchanged():
    assert classify("POST", "/api/tools/ocr-pdf") == "heavy"
    assert classify("POST", "/api/tools/unlock-pdf") == "unlock"
    assert classify("POST", "/api/tools/merge-pdf") == "tools"
    assert classify("POST", "/api/tools/watermark-pdf/preview") == "preview"
    assert classify("GET", "/health") is None


def test_every_bucket_has_a_rule():
    names = {classify("POST", path) for path in (
        "/api/uploads", "/api/tools/merge-pdf", "/api/tools/x/preview", "/api/tools/ocr-pdf", "/api/tools/pdf-to-word",
        "/api/tools/ai/chat", "/api/account/login", "/api/tools/unlock-pdf",
    )}
    names |= {classify("GET", path) for path in ("/api/jobs/x", "/api/jobs/x/download", "/api/jobs/x/thumbnails", "/api/other")}
    assert names <= set(RULES)