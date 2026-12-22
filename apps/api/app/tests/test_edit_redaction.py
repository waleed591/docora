import io

import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link

from app.core.errors import AppError
from app.engines.redact import validate_redactions
from app.tests.test_edit_annotations import annotations_of, mark
from app.tests.test_edit_pdf import edit, pdf_of, render, start, text, upload
from app.tests.test_edit_shapes import box, pixel
from app.tests.test_result_text import text_pdf

SECRET = b"CLASSIFIEDNINE"
# text_pdf draws each line from y = 50 points from the top of a 300 x 300 page, then 20 points lower for the next.
SECRET_PDF = text_pdf(["CLASSIFIEDNINE", "Second line"], ["Public notes"])
FIRST_LINE = [[30, 38, 230, 57]]  # covers the first line of page 1 and leaves the second line clear


def redact(page: int = 1, rects=None) -> dict:
    return {"type": "redact", "page": page, "rects": rects if rects is not None else FIRST_LINE}


def everything_in(path) -> bytes:
    """The file's raw bytes, plus every object in it with its streams decoded, so text can't hide in compression."""
    reader = PdfReader(str(path))
    parts = [path.read_bytes()]
    for number in range(1, int(reader.trailer["/Size"])):
        try:
            obj = reader.get_object(number)
        except Exception:
            continue
        if obj is None:
            continue
        parts.append(repr(obj).encode("utf-8", "replace"))
        getter = getattr(obj, "get_data", None)
        if getter is not None:
            try:
                parts.append(getter())
            except Exception:
                pass
    return b"\n".join(parts)


def is_black(colour: tuple[int, int, int]) -> bool:
    return all(channel < 40 for channel in colour)


def is_white(colour: tuple[int, int, int]) -> bool:
    return all(channel > 240 for channel in colour)


def test_redacted_text_is_gone_from_the_whole_file(client, tmp_path):
    before = everything_in(edit(client, tmp_path, SECRET_PDF, [text(x=250, y=280, text="x")]))
    assert SECRET in before

    path = edit(client, tmp_path, SECRET_PDF, [redact()])
    assert SECRET not in everything_in(path)
    reader = PdfReader(str(path))
    assert len(reader.pages) == 2

    # True redaction: the redacted text is gone, other text on the page survives
    page1_text = reader.pages[0].extract_text()
    assert SECRET.decode() not in page1_text
    assert "Second line" in page1_text


def test_the_area_is_black_and_the_rest_of_the_page_is_still_visible(client, tmp_path):
    png = render(edit(client, tmp_path, SECRET_PDF, [redact()]))
    assert is_black(pixel(png, 100, 47))
    assert is_white(pixel(png, 250, 150))
    second_line = Image.open(io.BytesIO(png)).convert("L").crop((30, 60, 200, 76))
    assert second_line.getextrema()[0] < 120  # the second line is still there, as part of the picture


def test_text_added_in_the_editor_can_be_redacted_too(client, tmp_path):
    objects = [text(text="TOPSECRET", x=60, y=100, size=20), redact(rects=[[50, 95, 200, 130]])]
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), objects)
    assert b"TOPSECRET" not in everything_in(path)
    assert is_black(pixel(render(path), 120, 112))


def test_annotations_under_a_redaction_are_gone(client, tmp_path):
    objects = [mark(rects=[[50, 60, 150, 80]], comment="SECRETCOMMENT"), redact(rects=[[40, 50, 160, 90]])]
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), objects)
    assert annotations_of(path) == []
    assert b"SECRETCOMMENT" not in everything_in(path)
    assert is_black(pixel(render(path), 100, 70))


def test_other_pages_are_left_as_they_were(client, tmp_path):
    objects = [redact(rects=[[30, 38, 100, 57]]), mark(page=2, rects=[[40, 40, 100, 56]])]
    path = edit(client, tmp_path, text_pdf(["Alpha"], ["Public notes"]), objects)
    reader = PdfReader(str(path))
    assert reader.pages[0].extract_text().strip() == ""
    assert "Public notes" in reader.pages[1].extract_text()
    assert len(annotations_of(path, 2)) == 1


def test_a_turned_page_is_redacted_where_you_see_it(client, tmp_path):
    pdf = pdf_of([(200, 300, 90)])  # displayed 300 x 200
    objects = [box("rect", x=20, y=30, w=100, h=50, color="#ff0000", fill="#ff0000", width=1), redact(rects=[[20, 30, 70, 80]])]
    path = edit(client, tmp_path, pdf, objects)
    png = render(path)
    assert Image.open(io.BytesIO(png)).size == (300, 200)
    assert is_black(pixel(png, 40, 55))
    red = pixel(png, 100, 55)
    assert red[0] > 200 and red[1] < 60 and red[2] < 60
    assert is_white(pixel(png, 200, 150))
    assert PdfReader(str(path)).pages[0].rotation == 0


def test_boxes_that_run_off_the_page_are_kept_on_it(client, tmp_path):
    png = render(edit(client, tmp_path, SECRET_PDF, [redact(rects=[[-50, -50, 400, 400]])]))
    for point in [(5, 5), (150, 150), (295, 295)]:
        assert is_black(pixel(png, *point))


def test_bookmarks_and_document_properties_are_dropped(client, tmp_path):
    writer = PdfWriter()
    writer.add_blank_page(width=300, height=300)
    writer.add_blank_page(width=300, height=300)
    writer.add_outline_item(title="Secret chapter", page_number=0)
    writer.add_metadata({"/Title": "Secret title"})
    buffer = io.BytesIO()
    writer.write(buffer)
    path = edit(client, tmp_path, buffer.getvalue(), [redact()])
    assert b"Secret" not in everything_in(path)
    assert PdfReader(str(path)).outline == []


def test_a_link_to_a_redacted_page_does_not_bring_it_back(client, tmp_path):
    writer = PdfWriter(clone_from=io.BytesIO(SECRET_PDF))
    writer.add_annotation(page_number=1, annotation=Link(rect=(10, 10, 60, 40), target_page_index=0))
    buffer = io.BytesIO()
    writer.write(buffer)
    path = edit(client, tmp_path, buffer.getvalue(), [redact()])
    assert SECRET not in everything_in(path)
    assert "Public notes" in PdfReader(str(path)).pages[1].extract_text()
    assert annotations_of(path, 2) == []


def test_bad_redaction_values_are_rejected(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    bad_objects = [
        redact(rects=[]),
        redact(rects=[[10, 10, 10, 20]]),
        redact(rects=[[10, 10, 20, 10.2]]),
        redact(rects=[[10, 10, 20, 20]] * 101),
        {"type": "redact", "page": 1},
        redact(page=0),
    ]
    for bad in bad_objects:
        assert start(client, source["id"], [bad]).status_code == 422, bad


def test_too_many_pages_to_redact_are_refused(client, monkeypatch):
    monkeypatch.setattr("app.api.edit_tools.MAX_REDACT_PAGES", 2)
    source = upload(client, pdf_of([(100, 100, 0)] * 3))
    response = start(client, source["id"], [redact(page=number, rects=[[1, 1, 50, 50]]) for number in range(1, 4)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_redactions"


def test_redacting_a_page_that_does_not_exist_is_refused(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    response = start(client, source["id"], [redact(page=2)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_the_safety_check_catches_a_page_that_still_has_text(client, tmp_path):
    # A file where we'll pretend "SECRET" was supposed to be redacted, but it wasn't
    pdf = text_pdf(["SECRET"], [])
    path = tmp_path / "out.pdf"
    path.write_bytes(pdf)

    with pytest.raises(AppError) as refused:
        validate_redactions(path, {1: {"SECRET"}})

    assert "still contains" in str(refused.value) or "still has" in str(refused.value)