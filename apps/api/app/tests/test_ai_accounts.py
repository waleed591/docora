from app.api.ai_tools import _calls
from app.tests.test_ai_summary import DOCUMENT, FakeExternal
from app.tests.test_edit_pdf import upload

PASSWORD = "correct horse battery"


def use_outside(monkeypatch):
    _calls.update(day=None, count=0)
    monkeypatch.setattr("app.api.ai_tools.get_provider", lambda name, settings=None: FakeExternal())


def summarize(client, provider: str = "gemini", **extra):
    source = upload(client, DOCUMENT)
    body = {"file_id": source["id"], "consent": True, "consent_provider": provider, **extra}
    return client.post("/api/tools/ai/summarize", json=body)


def used(client) -> int:
    return client.get("/api/account/me").json()["user"]["usage"]["ai_used"]


def test_outside_ai_needs_an_account_but_the_built_in_one_does_not(client, monkeypatch):
    assert summarize(client, "mock").status_code == 200
    use_outside(monkeypatch)
    response = summarize(client)
    assert response.status_code == 401 and response.json()["error"]["code"] == "sign_in_required"


def test_the_csrf_token_is_required(client, signed_in, monkeypatch):
    use_outside(monkeypatch)
    token = client.headers.pop("X-CSRF-Token")
    missing = summarize(client)
    assert missing.status_code == 403 and missing.json()["error"]["code"] == "csrf_failed"
    client.headers["X-CSRF-Token"] = "wrong"
    assert summarize(client).status_code == 403
    client.headers["X-CSRF-Token"] = token
    assert summarize(client).status_code == 200


def test_the_daily_allowance(client, signed_in, monkeypatch):
    use_outside(monkeypatch)
    monkeypatch.setattr("app.accounts.auth.ai_limits", lambda settings: (2, 50))
    assert summarize(client).status_code == 200
    assert summarize(client).status_code == 200
    blocked = summarize(client)
    assert blocked.status_code == 429 and blocked.json()["error"]["code"] == "ai_user_limit"
    assert used(client) == 2


def test_the_per_minute_allowance(client, signed_in, monkeypatch):
    use_outside(monkeypatch)
    monkeypatch.setattr("app.accounts.auth.ai_limits", lambda settings: (50, 1))
    assert summarize(client).status_code == 200
    blocked = summarize(client)
    assert blocked.status_code == 429 and blocked.json()["error"]["code"] == "ai_rate_limit"


def test_allowances_are_per_person(client, signed_in, monkeypatch):
    use_outside(monkeypatch)
    monkeypatch.setattr("app.accounts.auth.ai_limits", lambda settings: (1, 50))
    assert summarize(client).status_code == 200
    assert summarize(client).status_code == 429
    client.cookies.clear()
    second = client.post("/api/account/register", json={"email": "second@example.com", "password": PASSWORD})
    client.headers["X-CSRF-Token"] = second.json()["user"]["csrf"]
    assert summarize(client).status_code == 200


def test_refused_requests_are_not_charged(client, signed_in, monkeypatch):
    use_outside(monkeypatch)
    assert summarize(client, "mock").status_code == 400  # consent names the wrong provider
    assert summarize(client, consent=False).status_code == 400
    assert used(client) == 0


def test_the_built_in_provider_is_never_charged(client, signed_in):
    assert summarize(client, "mock").status_code == 200
    assert used(client) == 0