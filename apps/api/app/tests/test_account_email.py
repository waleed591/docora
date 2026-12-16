import re
import sqlite3
from types import SimpleNamespace

import httpx
import pytest

from app.accounts.mailer import MailError, send_email
from app.accounts.store import Store
from app.tests.test_ai_accounts import summarize, use_outside

EMAIL = "tester@example.com"
PASSWORD = "correct horse battery"


def register(client):
    return client.post("/api/account/register", json={"email": EMAIL, "password": PASSWORD})


def token_in(message: dict) -> str:
    found = re.search(r"token=([\w\-]+)", message["text"])
    assert found, message["text"]
    return found.group(1)


def code(response) -> str:
    return response.json()["error"]["code"]


def test_registering_sends_a_confirmation_link_that_works_once(client, outbox):
    user = register(client).json()["user"]
    assert user["verified"] is False and user["email_required"] is True
    assert [message["to"] for message in outbox] == [EMAIL]
    token = token_in(outbox[0])
    assert client.get("/api/account/me").json()["user"]["verified"] is False
    assert client.post("/api/account/verify", json={"token": token}).status_code == 200
    assert client.get("/api/account/me").json()["user"]["verified"] is True
    again = client.post("/api/account/verify", json={"token": token})
    assert again.status_code == 400 and code(again) == "invalid_token"


def test_a_bad_confirmation_link_is_refused(client, outbox):
    response = client.post("/api/account/verify", json={"token": "x" * 40})
    assert response.status_code == 400 and code(response) == "invalid_token"
    assert client.post("/api/account/verify", json={"token": "short"}).status_code == 422


def test_outside_ai_needs_a_confirmed_email_when_email_is_on(client, outbox, signed_in, monkeypatch):
    use_outside(monkeypatch)
    blocked = summarize(client)
    assert blocked.status_code == 403 and code(blocked) == "email_not_verified"
    assert client.post("/api/account/verify", json={"token": token_in(outbox[0])}).status_code == 200
    assert summarize(client).status_code == 200


def test_forgot_password_answers_the_same_for_every_address(client, outbox):
    register(client)
    outbox.clear()
    client.cookies.clear()
    known = client.post("/api/account/forgot", json={"email": EMAIL})
    unknown = client.post("/api/account/forgot", json={"email": "nobody@example.com"})
    junk = client.post("/api/account/forgot", json={"email": "not an email"})
    assert known.json() == unknown.json() == junk.json() == {"ok": True}
    assert [message["to"] for message in outbox] == [EMAIL]


def test_a_reset_link_sets_a_new_password_and_signs_everyone_out(client, outbox):
    register(client)
    outbox.clear()
    old_cookie = client.cookies.get("docora_session")
    client.post("/api/account/forgot", json={"email": EMAIL})
    token = token_in(outbox[0])
    new = "another long passphrase"
    assert client.post("/api/account/reset", json={"token": token, "password": new}).status_code == 200
    stale = client.get("/api/account/me", headers={"Cookie": f"docora_session={old_cookie}"})
    assert stale.json() == {"user": None}
    client.cookies.clear()
    assert client.post("/api/account/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 401
    signed_in = client.post("/api/account/login", json={"email": EMAIL, "password": new})
    assert signed_in.status_code == 200 and signed_in.json()["user"]["verified"] is True
    reused = client.post("/api/account/reset", json={"token": token, "password": "yet another passphrase"})
    assert reused.status_code == 400 and code(reused) == "invalid_token"


def test_a_weak_new_password_leaves_the_link_usable(client, outbox):
    register(client)
    outbox.clear()
    client.post("/api/account/forgot", json={"email": EMAIL})
    token = token_in(outbox[0])
    weak = client.post("/api/account/reset", json={"token": token, "password": "short"})
    assert weak.status_code == 400 and code(weak) == "invalid_password"
    assert client.post("/api/account/reset", json={"token": token, "password": "a better passphrase"}).status_code == 200


def test_reset_requests_are_limited_per_address(client, outbox):
    register(client)
    outbox.clear()
    for _ in range(5):
        assert client.post("/api/account/forgot", json={"email": EMAIL}).json() == {"ok": True}
    assert len(outbox) == 3


def test_reset_is_unavailable_without_email(client):
    response = client.post("/api/account/forgot", json={"email": EMAIL})
    assert response.status_code == 503 and code(response) == "email_unavailable"


def test_resending_the_confirmation(client, outbox, signed_in):
    outbox.clear()
    for _ in range(3):
        assert signed_in.post("/api/account/resend-verification").json() == {"ok": True, "already": False}
    assert len(outbox) == 3
    limited = signed_in.post("/api/account/resend-verification")
    assert limited.status_code == 429 and code(limited) == "too_many_attempts"
    assert signed_in.post("/api/account/verify", json={"token": token_in(outbox[-1])}).status_code == 200
    assert signed_in.post("/api/account/resend-verification").json() == {"ok": True, "already": True}


def test_the_brevo_call(monkeypatch):
    seen: dict = {}

    class Reply:
        status_code = 201

    monkeypatch.setattr(
        "app.accounts.mailer.httpx.post",
        lambda url, headers, json, timeout: seen.update(url=url, headers=headers, body=json) or Reply(),
    )
    settings = SimpleNamespace(brevo_api_key="key-secret", mail_from_email="no-reply@example.com", mail_from_name="Docora")
    send_email(settings, "a@b.co", "Hi", "plain", "<p>html</p>")
    assert seen["url"] == "https://api.brevo.com/v3/smtp/email"
    assert seen["headers"]["api-key"] == "key-secret"
    assert seen["body"]["sender"] == {"name": "Docora", "email": "no-reply@example.com"}
    assert seen["body"]["to"] == [{"email": "a@b.co"}] and seen["body"]["subject"] == "Hi"


def test_a_failed_send_is_reported_without_the_key(monkeypatch):
    settings = SimpleNamespace(brevo_api_key="key-secret", mail_from_email="no-reply@example.com", mail_from_name="Docora")

    class Refused:
        status_code = 401

    monkeypatch.setattr("app.accounts.mailer.httpx.post", lambda *a, **k: Refused())
    with pytest.raises(MailError) as refused:
        send_email(settings, "a@b.co", "Hi", "t", "h")
    assert "401" in str(refused.value) and "key-secret" not in str(refused.value)

    def down(*args, **kwargs):
        raise httpx.ConnectError("down")

    monkeypatch.setattr("app.accounts.mailer.httpx.post", down)
    with pytest.raises(MailError) as unreachable:
        send_email(settings, "a@b.co", "Hi", "t", "h")
    assert "key-secret" not in str(unreachable.value)


def test_an_older_database_gets_the_verified_column(tmp_path):
    path = tmp_path / "old.sqlite3"
    connection = sqlite3.connect(path)
    connection.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, "
        "password_hash TEXT NOT NULL, created_at INTEGER NOT NULL)"
    )
    connection.execute("INSERT INTO users (email, password_hash, created_at) VALUES ('a@b.co', 'x', 1)")
    connection.commit()
    connection.close()
    store = Store(path)
    row = store.user_by_email("a@b.co")
    assert row is not None and row["verified"] is False