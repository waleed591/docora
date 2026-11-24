import io
import time

import pytest
from reportlab.pdfgen import canvas

from app.engines import pdf_text
from app.tests.test_ocr import _tesseract_installed, scanned_pdf


def text_pdf(*pages: list[str]) -> bytes:
    """A PDF with real selectable text, one list of lines per page. An empty list is a blank page."""
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(300, 300))
    for lines in pages:
        y = 250
        for line in lines:
            pdf.drawString(40, y, line)
            y -= 20
        pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def upload(client, data: bytes) -> dict:
    response = client.post("/api/uploads", files={"file": ("doc.pdf", data, "application/pdf")})
    assert response.status_code == 201, response.text
    return response.json()


def run(client, path: str, payload: dict) -> dict:
    started = client.post(path, json=payload)
    assert started.status_code == 202, started.text
    job_id = started.json()["id"]
    deadline = time.time() + 90
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            return job
        time.sleep(0.1)
    raise AssertionError("job did not finish in time")


def rotated(client, data: bytes) -> dict:
    source = upload(client, data)
    return run(client, "/api/tools/rotate-pdf", {"file_id": source["id"], "angle": 90})


def test_a_page_returns_the_text_it_holds(client):
    job = rotated(client, text_pdf(["Quarterly report", "Revenue grew"], []))

    first = client.get(f"/api/jobs/{job['id']}/text/1")
    assert first.status_code == 200
    body = first.json()
    assert body["page"] == 1
    assert body["truncated"] is False
    assert "Quarterly report" in body["text"]
    assert "Revenue grew" in body["text"]
    assert "\r" not in body["text"]

    blank = client.get(f"/api/jobs/{job['id']}/text/2").json()
    assert blank["text"] == ""


def test_a_page_beyond_the_end_is_404(client):
    job = rotated(client, text_pdf(["One page"]))
    response = client.get(f"/api/jobs/{job['id']}/text/2")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "invalid_page"


def test_very_long_text_is_cut_short_and_says_so(client, monkeypatch):
    monkeypatch.setattr(pdf_text, "MAX_CHARS", 20)
    job = rotated(client, text_pdf(["This sentence is longer than twenty characters"]))
    body = client.get(f"/api/jobs/{job['id']}/text/1").json()
    assert body["truncated"] is True
    assert len(body["text"]) <= 20


def test_only_pdf_results_have_text(client):
    source = upload(client, text_pdf(["One"], ["Two"], ["Three"]))
    job = run(client, "/api/tools/split-pdf", {"file_id": source["id"], "mode": "each"})  # a ZIP
    response = client.get(f"/api/jobs/{job['id']}/text/1")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "not_previewable"


def test_an_unknown_job_has_no_text(client):
    assert client.get(f"/api/jobs/{'0' * 32}/text/1").status_code == 404


@pytest.mark.skipif(not _tesseract_installed(), reason="Tesseract is not installed")
def test_the_text_of_a_recognised_scan_can_be_read_back(client):
    source = upload(client, scanned_pdf(["Quarterly report", "Revenue grew steadily"]))
    job = run(client, "/api/tools/ocr-pdf", {"file_id": source["id"]})
    body = client.get(f"/api/jobs/{job['id']}/text/1").json()
    assert "quarterly" in body["text"].lower()