import io

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app.config import Settings, get_settings
from app.core.ratelimit import RateLimiter
from app.deps import get_job_manager, get_rate_limiter, get_storage
from app.jobs.manager import JobManager
from app.main import app
from app.storage.local import LocalStorage



@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(
        data_dir=tmp_path / "data",
        ai_provider="mock",
        max_upload_mb=1,
        max_pdf_pages=50,
        max_total_pages=60,
        rate_limit_enabled=False,
    )



@pytest.fixture
def client(settings):
    storage = LocalStorage(settings.data_dir, ttl_seconds=3600)
    jobs = JobManager()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_storage] = lambda: storage
    app.dependency_overrides[get_job_manager] = lambda: jobs
    app.dependency_overrides[get_rate_limiter] = lambda limiter=RateLimiter(): limiter
    yield TestClient(app)
    app.dependency_overrides.clear()
    jobs.shutdown()


@pytest.fixture
def make_pdf():
    """Build a real PDF. width lets tests tell documents apart by page size."""

    def build(pages: int = 1, width: int = 200, password: str | None = None) -> bytes:
        writer = PdfWriter()
        for _ in range(pages):
            writer.add_blank_page(width=width, height=200)
        if password:
            writer.encrypt(password)
        buffer = io.BytesIO()
        writer.write(buffer)
        return buffer.getvalue()

    return build


import pytest


@pytest.fixture(autouse=True)
def _isolated_accounts(tmp_path, monkeypatch):
    """Every test gets its own empty account database."""
    monkeypatch.setattr("app.accounts.store.db_path", lambda settings: tmp_path / "accounts.sqlite3")


@pytest.fixture
def outbox(monkeypatch):
    """Turns email on and collects what would have been sent."""
    sent: list[dict] = []
    monkeypatch.setattr("app.accounts.mailer.mail_enabled", lambda settings: True)
    monkeypatch.setattr(
        "app.accounts.mailer.send_email",
        lambda settings, to, subject, text, html: sent.append({"to": to, "subject": subject, "text": text}),
    )
    return sent

@pytest.fixture
def signed_in(client):
    """The test client, signed in as a new account, with the CSRF header set."""
    response = client.post("/api/account/register", json={"email": "tester@example.com", "password": "correct horse battery"})
    assert response.status_code == 200, response.text
    client.headers["X-CSRF-Token"] = response.json()["user"]["csrf"]
    return client


@pytest.fixture(autouse=True)
def _no_real_email(monkeypatch):
    """Tests never send real email, and never inherit email settings from the developer's .env."""
    monkeypatch.setattr("app.accounts.mailer.mail_enabled", lambda settings: False)