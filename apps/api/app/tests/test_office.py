import io
import time

import pypdfium2 as pdfium
import pytest
from pypdf import PdfReader

from app.config import get_settings
from app.core.errors import AppError
from app.engines.office import find_libreoffice
from app.tests.test_office_uploads import docx_bytes, pptx_bytes, xlsx_bytes


def _libreoffice_installed() -> bool:
    try:
        find_libreoffice(get_settings().libreoffice_cmd)
        return True
    except AppError:
        return False


pytestmark = pytest.mark.skipif(not _libreoffice_installed(), reason="LibreOffice is not installed")


def pdf_text(data: bytes) -> str:
    document = pdfium.PdfDocument(data)
    try:
        parts = []
        for index in range(len(document)):
            page = document[index]
            try:
                parts.append(page.get_textpage().get_text_range())
            finally:
                page.close()
        return " ".join(" ".join(parts).split()).lower()
    finally:
        document.close()


def upload(client, data: bytes, name: str) -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})
    assert response.status_code == 201, response.text
    return response.json()


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 240  # the first conversion creates LibreOffice's profile and is slow
    while time.time() < deadline:
        body = client.get(f"/api/jobs/{job_id}").json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.3)
    raise AssertionError("job did not finish in time")


def convert(client, file_id: str, source: str) -> dict:
    response = client.post("/api/tools/office-to-pdf", json={"file_id": file_id, "source": source})
    assert response.status_code == 202, response.text
    return finish(client, response.json()["id"])


def test_word_document_becomes_a_pdf(client):
    source = upload(client, docx_bytes("Hello from Word", "A second paragraph"), "report.docx")
    job = convert(client, source["id"], "word")
    assert job["status"] == "succeeded", job
    assert job["result_name"] == "report.pdf"

    data = client.get(job["download_url"]).content
    assert data.startswith(b"%PDF")
    text = pdf_text(data)
    assert "hello from word" in text
    assert "second paragraph" in text


def test_excel_workbook_becomes_a_pdf(client):
    source = upload(client, xlsx_bytes(), "budget.xlsx")
    job = convert(client, source["id"], "excel")
    assert job["status"] == "succeeded", job
    assert job["result_name"] == "budget.pdf"

    text = pdf_text(client.get(job["download_url"]).content)
    assert "quarterly revenue" in text
    assert "12345" in text


def test_powerpoint_slides_become_pages(client):
    source = upload(client, pptx_bytes("First slide", "Second slide"), "talk.pptx")
    job = convert(client, source["id"], "powerpoint")
    assert job["status"] == "succeeded", job

    data = client.get(job["download_url"]).content
    assert len(PdfReader(io.BytesIO(data)).pages) == 2
    text = pdf_text(data)
    assert "first slide" in text
    assert "second slide" in text


def test_a_conversion_that_is_too_long_fails_clearly(client):
    from openpyxl import Workbook

    workbook = Workbook()
    sheet = workbook.active
    for number in range(6000):
        sheet.append([f"Row {number}", number, "some filler text to fill out the row"])
    buffer = io.BytesIO()
    workbook.save(buffer)

    source = upload(client, buffer.getvalue(), "huge.xlsx")
    job = convert(client, source["id"], "excel")
    assert job["status"] == "failed"
    assert job["error_code"] == "output_too_long"


def test_the_wrong_kind_for_a_tool_is_rejected(client):
    source = upload(client, docx_bytes(), "letter.docx")
    response = client.post("/api/tools/office-to-pdf", json={"file_id": source["id"], "source": "excel"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_a_pdf_is_rejected_by_the_word_tool(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post("/api/tools/office-to-pdf", json={"file_id": pdf["id"], "source": "word"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_an_unknown_file_id_is_404(client):
    response = client.post("/api/tools/office-to-pdf", json={"file_id": "0" * 32, "source": "word"})
    assert response.status_code == 404