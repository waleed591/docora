import io

from PIL import Image
from pypdf import PdfReader

from app.tests.test_edit_pdf import finish
from app.tests.test_result_text import text_pdf

GOOD = text_pdf(["Hello repair"])


def upload_damaged(client, data: bytes, name: str = "broken.pdf", mime: str = "application/pdf"):
    return client.post("/api/uploads/damaged", files={"file": (name, data, mime)})


def repair(client, data: bytes):
    uploaded = upload_damaged(client, data)
    assert uploaded.status_code == 201, uploaded.text
    response = client.post("/api/tools/repair-pdf", json={"file_id": uploaded.json()["id"]})
    assert response.status_code == 202, response.text
    return finish(client, response.json()["id"])


def test_a_file_with_a_broken_ending_is_rebuilt_with_its_text(client, tmp_path):
    job = repair(client, GOOD[:-60])
    assert job["status"] == "succeeded", job
    assert job["result_name"] == "broken-repaired.pdf"
    path = tmp_path / "fixed.pdf"
    path.write_bytes(client.get(job["download_url"]).content)
    assert "Hello repair" in PdfReader(str(path)).pages[0].extract_text()


def test_a_healthy_pdf_can_be_run_through_repair_too(client):
    job = repair(client, GOOD)
    assert job["status"] == "succeeded" and job["result_name"].endswith("-repaired.pdf")


def test_a_file_with_nothing_to_recover_fails_clearly(client):
    job = repair(client, b"%PDF-1.4\nthis is not really a pdf at all")
    assert job["status"] == "failed" and job["error_code"] == "nothing_recoverable"


def test_something_that_is_not_a_pdf_is_refused(client):
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buffer, "PNG")
    refused = upload_damaged(client, buffer.getvalue(), "p.png", "image/png")
    assert refused.status_code == 415 and refused.json()["error"]["code"] == "unsupported_type"


def test_damaged_uploads_cannot_be_used_by_other_tools(client):
    file_id = upload_damaged(client, GOOD).json()["id"]
    assert client.post("/api/tools/merge-pdf", json={"file_ids": [file_id, file_id]}).status_code == 404


def test_unknown_files_are_refused(client):
    assert client.post("/api/tools/repair-pdf", json={"file_id": "0" * 32}).status_code == 404