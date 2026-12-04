import io

import pytest
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link

from app.core.errors import AppError
from app.engines.annotate import display_to_user, markup_line_width
from app.engines.edit_pdf import validate_output
from app.tests.test_edit_pdf import edit, ink_box, pdf_of, render, start, text, upload
from app.tests.test_edit_shapes import pixel

PAGE = pdf_of([(300, 300, 0)])  # 300 x 300 points, drawn at one pixel per point


def mark(kind: str = "highlight", **overrides) -> dict:
    base = {"type": kind, "page": 1, "color": "#ffff00", "rects": [[50, 60, 150, 80]], "comment": ""}
    return {**base, **overrides}


def note(**overrides) -> dict:
    base = {"type": "note", "page": 1, "x": 100, "y": 100, "text": "Check this", "color": "#ffd84d"}
    return {**base, **overrides}


def annotations_of(path, page: int = 1) -> list:
    annots = PdfReader(str(path)).pages[page - 1].get("/Annots")
    return [entry.get_object() for entry in annots.get_object()] if annots is not None else []


def is_yellow(colour: tuple[int, int, int]) -> bool:
    return colour[0] > 220 and colour[1] > 200 and colour[2] < 100


def is_white(colour: tuple[int, int, int]) -> bool:
    return all(channel > 240 for channel in colour)


def test_a_highlight_is_a_real_annotation(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [mark()])
    (annotation,) = annotations_of(path)
    assert annotation["/Subtype"] == "/Highlight"
    assert [float(v) for v in annotation["/Rect"]] == pytest.approx([49, 219, 151, 241])
    assert [float(v) for v in annotation["/QuadPoints"]] == pytest.approx([50, 240, 150, 240, 50, 220, 150, 220])
    assert [float(v) for v in annotation["/C"]] == pytest.approx([1, 1, 0])
    assert int(annotation["/F"]) == 4
    assert "/AP" in annotation


def test_a_highlight_shows_its_colour(client, tmp_path):
    png = render(edit(client, tmp_path, PAGE, [mark()]))
    assert is_yellow(pixel(png, 100, 70))
    assert is_white(pixel(png, 200, 200))


def test_a_highlight_does_not_hide_text(client, tmp_path):
    objects = [text(text="HHHH", size=40, x=50, y=45), mark(rects=[[45, 50, 215, 90]])]
    png = render(edit(client, tmp_path, PAGE, objects))
    darkest = Image.open(io.BytesIO(png)).convert("L").crop((50, 54, 215, 83)).getextrema()[0]
    assert darkest < 80  # the letters are still dark through the highlight
    assert is_yellow(pixel(png, 47, 70))


def test_an_underline(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [mark("underline", color="#ff0000")])
    assert annotations_of(path)[0]["/Subtype"] == "/Underline"
    left, top, right, bottom = ink_box(render(path))
    assert 48 <= left <= 52 and 148 <= right <= 152
    assert 77 <= top <= 80 and 79 <= bottom <= 81
    assert bottom - top <= 3


def test_a_strikethrough(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [mark("strikeout", color="#ff0000")])
    assert annotations_of(path)[0]["/Subtype"] == "/StrikeOut"
    _left, top, _right, bottom = ink_box(render(path))
    assert 68 <= top <= 70 and 70 <= bottom <= 72


def test_a_note_is_a_text_annotation(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [note()])
    (annotation,) = annotations_of(path)
    assert annotation["/Subtype"] == "/Text"
    assert str(annotation["/Contents"]) == "Check this"
    assert annotation["/Name"] == "/Comment"
    assert [float(v) for v in annotation["/Rect"]] == pytest.approx([100, 180, 120, 200])
    colour = pixel(render(path), 102, 102)
    assert colour[0] > 230 and colour[1] > 190 and colour[2] < 130


@pytest.mark.parametrize("rotation", [0, 90, 180, 270])
def test_annotations_land_where_placed_on_every_rotation(client, tmp_path, rotation):
    pdf = pdf_of([(300, 200, rotation)])  # displayed 300 x 200, or 200 x 300 when turned a quarter
    path = edit(client, tmp_path, pdf, [mark(rects=[[20, 30, 70, 50]]), note(x=100, y=120)])
    png = render(path)
    assert is_yellow(pixel(png, 22, 32)) and is_yellow(pixel(png, 68, 48))  # inside the highlight's corners
    assert is_white(pixel(png, 17, 27)) and is_white(pixel(png, 74, 54))  # and just outside them
    icon = pixel(png, 102, 122)
    assert icon[0] > 230 and icon[1] > 190 and icon[2] < 130


def test_annotations_on_a_page_that_is_also_edited_and_turned(client, tmp_path):
    pdf = pdf_of([(300, 200, 90)])
    objects = [text(text="H", size=30, x=20, y=100), mark(rects=[[20, 30, 70, 50]])]
    png = render(edit(client, tmp_path, pdf, objects))
    assert is_yellow(pixel(png, 45, 40))
    box = ink_box(png)  # only the black letter counts as ink
    assert box is not None and box[1] > 95


def test_a_comment_on_a_highlight(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [mark(comment="Caf\u00e9 \u2013 \u673a\nsecond line")])
    assert str(annotations_of(path)[0]["/Contents"]) == "Caf\u00e9 \u2013 \u673a\rsecond line"


def test_existing_annotations_are_kept(client, tmp_path):
    writer = PdfWriter()
    writer.add_blank_page(width=300, height=300)
    writer.add_annotation(page_number=0, annotation=Link(rect=(10, 10, 50, 50), url="https://example.com"))
    buffer = io.BytesIO()
    writer.write(buffer)
    path = edit(client, tmp_path, buffer.getvalue(), [mark()])
    assert sorted(str(a["/Subtype"]) for a in annotations_of(path)) == ["/Highlight", "/Link"]


def test_annotations_alone_are_enough_and_other_pages_are_untouched(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0), (300, 300, 0)]), [mark(), note(page=1)])
    assert len(PdfReader(str(path)).pages) == 2
    assert len(annotations_of(path, 1)) == 2
    assert annotations_of(path, 2) == []


def test_empty_notes_are_left_out_and_only_empty_notes_are_refused(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [note(text="   \n "), mark()])
    assert [str(a["/Subtype"]) for a in annotations_of(path)] == ["/Highlight"]

    source = upload(client, PAGE)
    response = start(client, source["id"], [note(text="  ")])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "nothing_to_save"


def test_bad_annotation_values_are_rejected(client):
    source = upload(client, PAGE)
    bad_objects = [
        mark(rects=[]),
        mark(rects=[[50, 60, 50, 80]]),
        mark(rects=[[50, 60, 150, 60.2]]),
        mark(rects=[[50, 60, 150, 80]] * 101),
        mark(comment="x" * 2001),
        mark(color="yellow"),
        mark("squiggly"),
        note(text="x" * 2001),
        note(color="gold"),
        {key: value for key, value in note().items() if key != "x"},
    ]
    for bad in bad_objects:
        assert start(client, source["id"], [bad]).status_code == 422, bad


def test_too_many_annotations_are_refused(client):
    source = upload(client, PAGE)
    response = start(client, source["id"], [mark()] * 201)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_annotations"


def test_an_annotation_on_a_missing_page_is_refused(client):
    source = upload(client, PAGE)
    response = start(client, source["id"], [note(page=2)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_display_to_user_for_every_rotation():
    box = (10.0, 20.0, 300.0, 200.0)  # left, bottom, width, height of the visible page area
    assert display_to_user(0, 0, box, 0) == (10, 220)
    assert display_to_user(50, 30, box, 0) == (60, 190)
    assert display_to_user(0, 0, box, 90) == (10, 20)
    assert display_to_user(10, 0, box, 90) == (10, 30)
    assert display_to_user(0, 0, box, 180) == (310, 20)
    assert display_to_user(0, 0, box, 270) == (310, 220)
    assert display_to_user(10, 0, box, 270) == (310, 210)


def test_validate_output_checks_annotations(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [mark()])
    validate_output(path, 1, [1], {1: 1})
    with pytest.raises(AppError) as refused:
        validate_output(path, 1, [1], {1: 5})
    assert refused.value.code == "export_invalid"


def test_markup_line_width_is_bounded():
    assert markup_line_width((0, 0, 10, 20)) == pytest.approx(1.4)
    assert markup_line_width((0, 0, 10, 5)) == 0.75
    assert markup_line_width((0, 0, 10, 100)) == 2.0