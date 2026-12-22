import pytest
from pypdf import PdfReader

from app.tests.test_edit_annotations import annotations_of, mark
from app.tests.test_edit_pdf import finish, ink_box, pdf_of, render, text, upload
from app.tests.test_edit_redaction import everything_in
from app.tests.test_result_text import text_pdf

PAGE = pdf_of([(300, 300, 0)])
TWO_PAGES = pdf_of([(300, 300, 0), (300, 300, 0)])
WATERMARK = {"text": "DRAFT", "layout": "horizontal", "size": "large", "color": "red", "opacity": 100}


def send(client, pdf: bytes, objects=None, **extra):
    source = upload(client, pdf)
    return client.post("/api/tools/edit-pdf", json={"file_id": source["id"], "objects": objects or [], **extra})


def stamped(client, tmp_path, pdf: bytes, objects=None, **extra):
    response = send(client, pdf, objects, **extra)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    path = tmp_path / "stamped.pdf"
    path.write_bytes(client.get(job["download_url"]).content)
    return path


def test_a_watermark_is_added_to_every_page(client, tmp_path):
    path = stamped(client, tmp_path, TWO_PAGES, watermark=WATERMARK)
    reader = PdfReader(str(path))
    assert len(reader.pages) == 2
    for number, page in enumerate(reader.pages, start=1):
        assert "DRAFT" in page.extract_text()
        assert ink_box(render(path, number)) is not None


def test_page_numbers_are_added_and_the_first_page_can_be_skipped(client, tmp_path):
    numbers = {"position": "bottom-center", "format": "number", "start": 1, "skip_first": False}
    path = stamped(client, tmp_path, TWO_PAGES, page_numbers=numbers)
    assert ink_box(render(path, 1)) is not None
    assert ink_box(render(path, 2)) is not None

    path = stamped(client, tmp_path, TWO_PAGES, page_numbers={**numbers, "skip_first": True})
    assert ink_box(render(path, 1)) is None
    assert ink_box(render(path, 2)) is not None


def test_stamps_and_edits_work_together(client, tmp_path):
    objects = [text(text="HELLO", x=20, y=20, size=20)]
    path = stamped(client, tmp_path, PAGE, objects, watermark=WATERMARK, page_numbers={"format": "number"})
    page_text = PdfReader(str(path)).pages[0].extract_text()
    assert "HELLO" in page_text
    assert "DRAFT" in page_text


def test_stamps_alone_are_enough_to_save(client, tmp_path):
    assert ink_box(render(stamped(client, tmp_path, PAGE, watermark=WATERMARK))) is not None
    assert ink_box(render(stamped(client, tmp_path, PAGE, page_numbers={}))) is not None


def test_nothing_at_all_is_still_refused(client):
    assert send(client, PAGE).status_code == 422
    blank = send(client, PAGE, [text(text="   ")])
    assert blank.status_code == 400
    assert blank.json()["error"]["code"] == "nothing_to_save"


def test_bad_watermark_values_are_rejected(client):
    bad_marks = [
        {**WATERMARK, "text": ""},
        {**WATERMARK, "text": "x" * 61},
        {**WATERMARK, "opacity": 5},
        {**WATERMARK, "opacity": 101},
        {**WATERMARK, "color": "pink"},
        {**WATERMARK, "layout": "upside-down"},
        {**WATERMARK, "size": "huge"},
    ]
    for bad in bad_marks:
        assert send(client, PAGE, watermark=bad).status_code == 422, bad


def test_a_watermark_that_cannot_be_drawn_is_refused(client):
    foreign = send(client, PAGE, watermark={**WATERMARK, "text": "\u673a\u5bc6"})
    assert foreign.status_code == 400
    assert foreign.json()["error"]["code"] == "unsupported_characters"
    blank = send(client, PAGE, watermark={**WATERMARK, "text": "   "})
    assert blank.status_code == 400
    assert blank.json()["error"]["code"] == "invalid_text"


def test_bad_page_number_values_are_rejected(client):
    bad_numbers = [
        {"position": "middle"},
        {"format": "roman"},
        {"start": 0},
        {"start": 10000},
        {"skip_first": "maybe"},
    ]
    for bad in bad_numbers:
        assert send(client, PAGE, page_numbers=bad).status_code == 422, bad


def test_annotations_survive_stamping(client, tmp_path):
    path = stamped(client, tmp_path, PAGE, [mark()], watermark=WATERMARK, page_numbers={})
    assert [str(a["/Subtype"]) for a in annotations_of(path)] == ["/Highlight"]


def test_stamped_pages_can_be_redacted(client, tmp_path):
    pdf = text_pdf(["CLASSIFIEDNINE", "Second line"], ["Public notes"])
    redaction = {"type": "redact", "page": 1, "rects": [[30, 38, 230, 57]]}
    path = stamped(client, tmp_path, pdf, [redaction], watermark=WATERMARK)
    reader = PdfReader(str(path))
    page1_text = reader.pages[0].extract_text()
    assert "CLASSIFIEDNINE" not in page1_text
    assert "Second line" in page1_text
    # Watermark survives — it's outside the redaction box
    assert "DRAFT" in page1_text