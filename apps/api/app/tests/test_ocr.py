import io
import time

import pypdfium2 as pdfium
import pytest
from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas

from app.config import get_settings
from app.core.errors import AppError
from app.engines.ocr import find_tesseract


def _tesseract_installed() -> bool:
    try:
        find_tesseract(get_settings().tesseract_cmd)
        return True
    except AppError:
        return False


pytestmark = pytest.mark.skipif(not _tesseract_installed(), reason="Tesseract is not installed")


def load_font(size: int):
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def text_image(lines: list[str]) -> Image.Image:
    image = Image.new("RGB", (1200, 120 * len(lines) + 80), "white")
    draw = ImageDraw.Draw(image)
    font = load_font(64)
    y = 40
    for line in lines:
        draw.text((60, y), line, fill="black", font=font)
        y += 120
    return image


def png_bytes(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def scanned_pdf(lines: list[str]) -> bytes:
    """A PDF that is only a picture of text, like a scan."""
    buffer = io.BytesIO()
    text_image(lines).save(buffer, "PDF", resolution=150.0)
    return buffer.getvalue()


def text_pdf(text: str) -> bytes:
    """A PDF with real, selectable text."""
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(595, 842))
    pdf.setFont("Helvetica", 18)
    pdf.drawString(72, 760, text)
    pdf.save()
    return buffer.getvalue()


def joined(*pdfs: bytes) -> bytes:
    writer = PdfWriter()
    for data in pdfs:
        writer.append(PdfReader(io.BytesIO(data)))
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def pdf_text(data: bytes, page_index: int) -> str:
    document = pdfium.PdfDocument(data)
    try:
        page = document[page_index]
        try:
            return " ".join(page.get_textpage().get_text_range().split()).lower()
        finally:
            page.close()
    finally:
        document.close()


def upload(client, data: bytes, name: str, mime: str) -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 90
    while time.time() < deadline:
        body = client.get(f"/api/jobs/{job_id}").json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.2)
    raise AssertionError("job did not finish in time")


def run(client, path: str, payload: dict) -> dict:
    response = client.post(path, json=payload)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    return job


def run_expecting_failure(client, path: str, payload: dict) -> dict:
    response = client.post(path, json=payload)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "failed", job
    return job


def test_language_list_includes_english(client):
    response = client.get("/api/tools/ocr-languages")
    assert response.status_code == 200
    codes = [entry["code"] for entry in response.json()["languages"]]
    assert "eng" in codes
    assert "osd" not in codes


def test_image_to_text_reads_a_clean_image(client):
    source = upload(client, png_bytes(text_image(["INVOICE 12345", "Total due 99.50"])), "bill.png", "image/png")
    job = run(client, "/api/tools/image-to-text", {"file_id": source["id"]})
    assert job["result_name"] == "bill.txt"

    download = client.get(job["download_url"])
    assert download.headers["content-type"].startswith("text/plain")
    text = download.content.decode("utf-8")
    assert "invoice" in text.lower()
    assert "12345" in text


def test_image_to_text_fails_clearly_on_a_blank_image(client):
    blank = png_bytes(Image.new("RGB", (800, 600), "white"))
    source = upload(client, blank, "blank.png", "image/png")
    job = run_expecting_failure(client, "/api/tools/image-to-text", {"file_id": source["id"]})
    assert job["error_code"] == "no_text_found"


def test_image_to_text_rejects_a_pdf(client):
    source = upload(client, text_pdf("This is a real PDF document"), "doc.pdf", "application/pdf")
    response = client.post("/api/tools/image-to-text", json={"file_id": source["id"]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_unknown_language_is_rejected(client):
    source = upload(client, png_bytes(text_image(["Hello"])), "hello.png", "image/png")
    response = client.post("/api/tools/image-to-text", json={"file_id": source["id"], "language": "xyz"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_language"


def test_language_cannot_be_used_to_pass_options(client):
    source = upload(client, png_bytes(text_image(["Hello"])), "hello.png", "image/png")
    response = client.post("/api/tools/image-to-text", json={"file_id": source["id"], "language": "-c"})
    assert response.status_code == 422


def test_scanned_pdf_becomes_searchable(client):
    source = upload(client, scanned_pdf(["Quarterly report", "Revenue grew steadily"]), "scan.pdf", "application/pdf")
    assert source["pages"] == 1
    job = run(client, "/api/tools/ocr-pdf", {"file_id": source["id"]})
    assert job["result_name"] == "scan-searchable.pdf"

    result = client.get(job["download_url"]).content
    assert len(PdfReader(io.BytesIO(result)).pages) == 1
    assert "quarterly" in pdf_text(result, 0)


def test_pages_that_already_have_text_are_kept(client):
    mixed = joined(
        text_pdf("This page already has genuine selectable text"),
        scanned_pdf(["Scanned page two", "Needs recognition"]),
    )
    source = upload(client, mixed, "mixed.pdf", "application/pdf")
    job = run(client, "/api/tools/ocr-pdf", {"file_id": source["id"]})

    result = client.get(job["download_url"]).content
    assert len(PdfReader(io.BytesIO(result)).pages) == 2
    assert "genuine" in pdf_text(result, 0)
    assert "recognition" in pdf_text(result, 1)


def test_a_pdf_that_already_has_text_is_refused(client):
    source = upload(client, text_pdf("This page already has genuine selectable text"), "text.pdf", "application/pdf")
    job = run_expecting_failure(client, "/api/tools/ocr-pdf", {"file_id": source["id"]})
    assert job["error_code"] == "already_searchable"


def test_too_many_pages_for_ocr_is_rejected(client, make_pdf):
    source = upload(client, make_pdf(pages=21), "long.pdf", "application/pdf")
    response = client.post("/api/tools/ocr-pdf", json={"file_id": source["id"]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_pages_for_ocr"


def test_ocr_pdf_rejects_an_image(client):
    source = upload(client, png_bytes(text_image(["Hello"])), "hello.png", "image/png")
    response = client.post("/api/tools/ocr-pdf", json={"file_id": source["id"]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_unknown_file_ids_are_404(client):
    assert client.post("/api/tools/ocr-pdf", json={"file_id": "0" * 32}).status_code == 404
    assert client.post("/api/tools/image-to-text", json={"file_id": "0" * 32}).status_code == 404