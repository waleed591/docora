import base64
import io

from PIL import Image
from pypdf import PdfReader, PdfWriter

from app.engines.pdf_edit import add_page_numbers

TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)
ALL_WHITE = ((255, 255), (255, 255), (255, 255))


def pdf_bytes(pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=300, height=300)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(client, data: bytes, name: str = "doc.pdf", mime: str = "application/pdf") -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def has_ink(png: bytes) -> bool:
    """True if anything other than blank white was drawn."""
    return Image.open(io.BytesIO(png)).convert("RGB").getextrema() != ALL_WHITE


def text_of(path) -> str:
    return " ".join(PdfReader(str(path)).pages[0].extract_text().split())


def test_the_watermark_preview_shows_the_watermark(client):
    source = upload(client, pdf_bytes(3))
    response = client.post(
        "/api/tools/watermark-pdf/preview", json={"file_id": source["id"], "text": "DRAFT", "page": 2}
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert has_ink(response.content)


def test_the_watermark_preview_refuses_a_page_that_does_not_exist(client):
    source = upload(client, pdf_bytes(3))
    response = client.post(
        "/api/tools/watermark-pdf/preview", json={"file_id": source["id"], "text": "DRAFT", "page": 4}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_the_watermark_preview_refuses_text_the_fonts_cannot_draw(client):
    source = upload(client, pdf_bytes(1))
    response = client.post("/api/tools/watermark-pdf/preview", json={"file_id": source["id"], "text": "\u673a\u5bc6"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "unsupported_characters"


def test_the_page_number_preview_shows_a_number(client):
    source = upload(client, pdf_bytes(3))
    response = client.post("/api/tools/page-numbers/preview", json={"file_id": source["id"], "page": 2})
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert has_ink(response.content)


def test_the_page_number_preview_respects_leaving_the_first_page_blank(client):
    source = upload(client, pdf_bytes(3))
    first = client.post(
        "/api/tools/page-numbers/preview", json={"file_id": source["id"], "page": 1, "skip_first": True}
    )
    second = client.post(
        "/api/tools/page-numbers/preview", json={"file_id": source["id"], "page": 2, "skip_first": True}
    )
    assert not has_ink(first.content)
    assert has_ink(second.content)


def test_numbering_a_single_page_uses_its_real_position(tmp_path):
    source = tmp_path / "one.pdf"
    source.write_bytes(pdf_bytes(1))
    output = tmp_path / "out.pdf"
    add_page_numbers(source, output, "bottom-center", "page_n_of_total", 1, False, preview_index=2, preview_total=5)
    assert text_of(output) == "Page 3 of 5"


def test_numbering_with_the_first_page_skipped_counts_from_the_second(tmp_path):
    source = tmp_path / "one.pdf"
    source.write_bytes(pdf_bytes(1))

    cover = tmp_path / "cover.pdf"
    add_page_numbers(source, cover, "bottom-center", "page_n_of_total", 1, True, preview_index=0, preview_total=5)
    assert text_of(cover) == ""

    second = tmp_path / "second.pdf"
    add_page_numbers(source, second, "bottom-center", "page_n_of_total", 1, True, preview_index=1, preview_total=5)
    assert text_of(second) == "Page 1 of 4"


def test_previews_reject_images_and_unknown_files(client):
    png = upload(client, TINY_PNG, "p.png", "image/png")
    requests = (
        ("/api/tools/watermark-pdf/preview", {"text": "X"}),
        ("/api/tools/page-numbers/preview", {}),
    )
    for path, extra in requests:
        refused = client.post(path, json={"file_id": png["id"], **extra})
        assert refused.status_code == 400, path
        assert refused.json()["error"]["code"] == "wrong_file_type", path
        assert client.post(path, json={"file_id": "0" * 32, **extra}).status_code == 404, path