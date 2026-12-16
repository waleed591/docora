import pytest

from app.accounts.store import Store, hash_token

PASSWORD = "correct horse battery"
GOOD = {"email": "Tester@Example.com", "password": PASSWORD}


def register(client, **override):
    return client.post("/api/account/register", json={**GOOD, **override})


def use_csrf(client, response):
    client.headers["X-CSRF-Token"] = response.json()["user"]["csrf"]


def error_code(response) -> str:
    return response.json()["error"]["code"]


def test_registering_signs_you_in(client):
    response = register(client)
    assert response.status_code == 200, response.text
    user = response.json()["user"]
    assert user["email"] == "tester@example.com" and user["csrf"]
    assert user["usage"]["ai_used"] == 0
    assert PASSWORD not in response.text
    cookie = response.headers["set-cookie"].lower()
    assert "docora_session=" in cookie and "httponly" in cookie and "samesite=lax" in cookie
    assert client.get("/api/account/me").json()["user"]["email"] == "tester@example.com"


def test_nobody_is_signed_in_by_default(client):
    assert client.get("/api/account/me").json() == {"user": None}


def test_the_same_email_cannot_register_twice(client):
    assert register(client).status_code == 200
    again = register(client, email="TESTER@example.com")
    assert again.status_code == 409 and error_code(again) == "email_taken"


def test_weak_passwords_are_refused(client, monkeypatch):
    monkeypatch.setattr("app.api.account_routes.MAX_REGISTRATIONS", 1000)
    weak = ["short", "        ", "password", "aaaaaaaaaaaa", "x" * 129, "abcdefgh\x07", "tester@example.com"]
    for password in weak:
        response = register(client, password=password)
        assert response.status_code == 400, password
        assert error_code(response) == "invalid_password"


def test_bad_emails_are_refused(client, monkeypatch):
    monkeypatch.setattr("app.api.account_routes.MAX_REGISTRATIONS", 1000)
    for email in ["nope", "a@b", "@example.com", "a b@example.com"]:
        response = register(client, email=email)
        assert response.status_code == 400 and error_code(response) == "invalid_email", email
    assert register(client, email="x" * 300 + "@example.com").status_code == 422


def test_signing_in_and_wrong_details(client):
    register(client)
    client.cookies.clear()
    wrong = client.post("/api/account/login", json={"email": GOOD["email"], "password": "not the password"})
    unknown = client.post("/api/account/login", json={"email": "nobody@example.com", "password": PASSWORD})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()  # an unknown email looks the same as a wrong password
    right = client.post("/api/account/login", json=GOOD)
    assert right.status_code == 200 and right.json()["user"]["email"] == "tester@example.com"


def test_repeated_failures_lock_sign_in(client):
    register(client)
    client.cookies.clear()
    for _ in range(5):
        assert client.post("/api/account/login", json={**GOOD, "password": "wrong password"}).status_code == 401
    locked = client.post("/api/account/login", json=GOOD)  # even the right password is refused while locked
    assert locked.status_code == 429 and error_code(locked) == "too_many_attempts"


def test_signing_out_ends_the_session_on_the_server(client):
    use_csrf(client, register(client))
    token = client.cookies.get("docora_session")
    assert client.post("/api/account/logout").status_code == 200
    assert client.get("/api/account/me").json() == {"user": None}
    stale = client.get("/api/account/me", headers={"Cookie": f"docora_session={token}"})
    assert stale.json() == {"user": None}


def test_changes_need_the_csrf_token(client):
    use_csrf(client, register(client))
    token = client.headers.pop("X-CSRF-Token")
    missing = client.post("/api/account/delete", json={"password": PASSWORD})
    assert missing.status_code == 403 and error_code(missing) == "csrf_failed"
    wrong = client.post("/api/account/delete", json={"password": PASSWORD}, headers={"X-CSRF-Token": "nope"})
    assert wrong.status_code == 403
    assert client.get("/api/account/me").json()["user"] is not None  # nothing was deleted
    client.headers["X-CSRF-Token"] = token


def test_deleting_an_account(client):
    use_csrf(client, register(client))
    refused = client.post("/api/account/delete", json={"password": "not the password"})
    assert refused.status_code == 401 and error_code(refused) == "invalid_credentials"
    assert client.get("/api/account/me").json()["user"] is not None
    assert client.post("/api/account/delete", json={"password": PASSWORD}).json() == {"deleted": True}
    assert client.get("/api/account/me").json() == {"user": None}
    assert client.post("/api/account/login", json=GOOD).status_code == 401


def test_changing_a_password(client):
    use_csrf(client, register(client))
    new = "another long passphrase"
    wrong = client.post("/api/account/password", json={"current": "not it", "new": new})
    assert wrong.status_code == 401
    weak = client.post("/api/account/password", json={"current": PASSWORD, "new": "short"})
    assert weak.status_code == 400
    old_cookie = client.cookies.get("docora_session")
    changed = client.post("/api/account/password", json={"current": PASSWORD, "new": new})
    assert changed.status_code == 200
    assert client.get("/api/account/me", headers={"Cookie": f"docora_session={old_cookie}"}).json() == {"user": None}
    client.cookies.clear()
    assert client.post("/api/account/login", json=GOOD).status_code == 401
    assert client.post("/api/account/login", json={**GOOD, "password": new}).status_code == 200


def test_registration_can_be_closed(client, monkeypatch):
    monkeypatch.setattr("app.api.account_routes.registration_open", lambda settings: False)
    response = register(client)
    assert response.status_code == 403 and error_code(response) == "registration_closed"


def test_registrations_are_limited_per_address(client):
    for number in range(5):
        assert register(client, email=f"user{number}@example.com").status_code == 200
    blocked = register(client, email="user6@example.com")
    assert blocked.status_code == 429 and error_code(blocked) == "too_many_attempts"


def test_expired_sessions_are_refused(tmp_path):
    store = Store(tmp_path / "sessions.sqlite3")
    user = store.create_user("a@b.co", "hash")
    expired, _ = store.create_session(user, -10)
    assert store.session(hash_token(expired)) is None
    live, csrf = store.create_session(user, 100)
    found = store.session(hash_token(live))
    assert found is not None and found["email"] == "a@b.co" and found["csrf"] == csrf


def test_usage_limits_are_counted_in_windows(tmp_path):
    store = Store(tmp_path / "usage.sqlite3")
    user = store.create_user("a@b.co", "x")
    limits = [(60, 2), (86400, 3)]
    assert store.reserve(user, "ai", limits) is None
    assert store.reserve(user, "ai", limits) is None
    assert store.reserve(user, "ai", limits) == 60
    assert store.usage_count(user, "ai", 86400) == 2
    other = store.create_user("c@d.co", "x")
    assert store.reserve(other, "ai", limits) is None