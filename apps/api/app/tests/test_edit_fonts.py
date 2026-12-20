from app.tests.test_edit_pdf import edit, ink_box, pdf_of, render, start, text, upload
from app.tests.test_edit_shapes import box, ink_in
from app.tests.test_result_text import text_pdf

PAGE = pdf_of([(300, 300, 0)])


def width_of(client, tmp_path, string: str, font: str) -> int:
    left, _top, right, _bottom = ink_box(render(edit(client, tmp_path, PAGE, [text(text=string, size=20, font=font)])))
    return right - left


def test_courier_gives_every_letter_the_same_width(client, tmp_path):
    courier = abs(width_of(client, tmp_path, "iiiiiiii", "courier") - width_of(client, tmp_path, "WWWWWWWW", "courier"))
    helvetica = abs(width_of(client, tmp_path, "iiiiiiii", "helvetica") - width_of(client, tmp_path, "WWWWWWWW", "helvetica"))
    assert courier < 14
    assert helvetica > 60


def test_times_and_courier_are_saved_as_their_own_pdf_fonts(client, tmp_path):
    for font, name in (("times", b"Times-Roman"), ("courier", b"Courier")):
        path = edit(client, tmp_path, PAGE, [text(text="Hello", font=font)])
        assert name in path.read_bytes()


def test_bold_and_italic_combine_with_a_font(client, tmp_path):
    path = edit(client, tmp_path, PAGE, [text(text="Hello", font="times", bold=True, italic=True)])
    assert b"Times-BoldItalic" in path.read_bytes()


def test_an_unknown_font_is_rejected(client):
    source = upload(client, PAGE)
    assert start(client, source["id"], [text(font="comic")]).status_code == 422


def test_a_cover_hides_the_original_line(client, tmp_path):
    pdf = text_pdf(["CLASSIFIEDNINE", "Second line"])
    cover = box("rect", x=30, y=38, w=200, h=22, color="#ffffff", width=0.5, fill="#ffffff")
    path = edit(client, tmp_path, pdf, [cover, text(text="New words", x=40, y=150, size=14)])
    png = render(path)
    assert ink_in(png, (0, 35, 300, 58)) is None  # the first line is gone from view
    assert ink_in(png, (0, 140, 300, 180)) is not None  # and the new text is there