import io

from PIL import Image
from pypdf import PdfReader

from app.tests.test_edit_annotations import annotations_of, mark
from app.tests.test_edit_pdf import edit, finish, ink_box, pdf_of, render, upload
from app.tests.test_edit_redaction import everything_in
from app.tests.test_edit_shapes import pixel
from app.tests.test_result_text import text_pdf


def flatten(client, tmp_path, pdf: bytes, **extra):
    source = upload(client, pdf)
    response = client.post("/api/tools/flatten-pdf", json={"file_id": source["id"], **extra})
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    path = tmp_path / "flat.pdf"
    path.write_bytes(client.get(job["download_url"]).content)
    return path


def test_text_becomes_part_of_the_picture(client, tmp_path):
    path = flatten(client, tmp_path, text_pdf(["FLATTENME"], ["Page two"]))
    reader = PdfReader(str(path))
    assert len(reader.pages) == 2
    assert all(page.extract_text().strip() == "" for page in reader.pages)
    assert b"FLATTENME" not in everything_in(path)
    assert ink_box(render(path, 1)) is not None  # the words are still visible, as pixels


def test_annotations_are_drawn_into_the_page(client, tmp_path):
    annotated = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [mark()])
    assert len(annotations_of(annotated)) == 1
    path = flatten(client, tmp_path, annotated.read_bytes())
    assert annotations_of(path) == []
    colour = pixel(render(path), 100, 70)
    assert colour[0] > 220 and colour[1] > 200 and colour[2] < 100  # the yellow highlight is still there


def test_a_turned_page_keeps_the_size_you_see(client, tmp_path):
    path = flatten(client, tmp_path, pdf_of([(200, 300, 90)]), dpi=150)
    assert Image.open(io.BytesIO(render(path))).size == (300, 200)
    assert PdfReader(str(path)).pages[0].rotation == 0


def test_bad_values_are_rejected(client):
    source = upload(client, pdf_of([(100, 100, 0)]))
    for bad in [{"dpi": 100}, {"dpi": "high"}]:
        response = client.post("/api/tools/flatten-pdf", json={"file_id": source["id"], **bad})
        assert response.status_code == 422, bad


def test_images_and_unknown_files_are_refused(client):
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), "white").save(buffer, "PNG")
    image = upload(client, buffer.getvalue(), "p.png", "image/png")
    refused = client.post("/api/tools/flatten-pdf", json={"file_id": image["id"]})
    assert refused.status_code == 400
    assert refused.json()["error"]["code"] == "wrong_file_type"
    assert client.post("/api/tools/flatten-pdf", json={"file_id": "0" * 32}).status_code == 404


def test_too_many_pages_are_refused(client, monkeypatch):
    monkeypatch.setattr("app.api.flatten_tools.MAX_FLATTEN_PAGES", 2)
    source = upload(client, pdf_of([(100, 100, 0)] * 3))
    response = client.post("/api/tools/flatten-pdf", json={"file_id": source["id"]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_pages_for_flatten"