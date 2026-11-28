import io

import pytest
from PIL import Image, ImageChops

from app.engines.edit_pdf import arrow_geometry
from app.tests.test_edit_pdf import edit, ink_box, pdf_of, render, start, text, upload

PAGE = pdf_of([(300, 300, 0)])  # 300 x 300 points, drawn at one pixel per point


def line(kind: str = "line", **overrides) -> dict:
    base = {"type": kind, "page": 1, "x1": 50, "y1": 100, "x2": 250, "y2": 100, "color": "#000000", "width": 4}
    return {**base, **overrides}


def box(kind: str = "rect", **overrides) -> dict:
    base = {"type": kind, "page": 1, "x": 50, "y": 60, "w": 100, "h": 80, "color": "#000000", "width": 4, "fill": None}
    return {**base, **overrides}


def pen(points: list[list[float]], **overrides) -> dict:
    return {**{"type": "freehand", "page": 1, "points": points, "color": "#000000", "width": 3}, **overrides}


def pixel(png: bytes, x: int, y: int) -> tuple[int, int, int]:
    return Image.open(io.BytesIO(png)).convert("RGB").getpixel((x, y))


def ink_in(png: bytes, region: tuple[int, int, int, int]):
    """Like ink_box, but only inside a region. The box is in the region's own coordinates."""
    gray = Image.open(io.BytesIO(png)).convert("L").crop(region)
    return ImageChops.invert(gray).point(lambda value: 255 if value > 100 else 0).getbbox()


def is_white(colour: tuple[int, int, int]) -> bool:
    return all(channel > 240 for channel in colour)


def test_a_line_is_drawn_between_its_ends(client, tmp_path):
    left, top, right, bottom = ink_box(render(edit(client, tmp_path, PAGE, [line()])))
    assert 45 <= left <= 51
    assert 249 <= right <= 255
    assert 96 <= top <= 99
    assert 101 <= bottom <= 104


def test_an_arrow_ends_in_a_head(client, tmp_path):
    _l, top, _r, bottom = ink_box(render(edit(client, tmp_path, PAGE, [line("line", width=2)])))
    line_height = bottom - top
    _l, top, right, bottom = ink_box(render(edit(client, tmp_path, PAGE, [line("arrow", width=2)])))
    assert bottom - top >= line_height + 3  # the head is much taller than the shaft
    assert 248 <= right <= 252  # and the tip stops at the end point


def test_a_rectangle_is_outlined_and_hollow(client, tmp_path):
    png = render(edit(client, tmp_path, PAGE, [box(color="#ff0000")]))
    left, top, right, bottom = ink_box(png)
    assert 45 <= left <= 51 and 150 <= right <= 155
    assert 55 <= top <= 61 and 140 <= bottom <= 145
    assert is_white(pixel(png, 100, 100))
    red, green, _blue = pixel(png, 50, 100)
    assert red > 200 and green < 80


def test_a_filled_rectangle_is_filled(client, tmp_path):
    png = render(edit(client, tmp_path, PAGE, [box(color="#ff0000", fill="#0000ff")]))
    red, _green, blue = pixel(png, 100, 100)
    assert blue > 200 and red < 80


def test_an_ellipse_is_round(client, tmp_path):
    png = render(edit(client, tmp_path, PAGE, [box("ellipse", x=50, y=50, w=200, h=100, width=2)]))
    left, top, right, bottom = ink_box(png)
    assert 46 <= left <= 52 and 248 <= right <= 254
    assert 46 <= top <= 52 and 148 <= bottom <= 154
    assert is_white(pixel(png, 55, 55))  # a corner of its box is empty, unlike a rectangle
    assert ink_in(png, (140, 44, 160, 56)) is not None  # but the top edge is drawn


def test_freehand_follows_its_points(client, tmp_path):
    png = render(edit(client, tmp_path, PAGE, [pen([[50, 50], [50, 150], [150, 150]])]))
    left, top, right, bottom = ink_box(png)
    assert 46 <= left <= 50 and 46 <= top <= 50
    assert 151 <= right <= 155 and 151 <= bottom <= 155
    assert is_white(pixel(png, 140, 60))  # the corner where no line was drawn


def test_drawings_go_under_text_whatever_order_they_were_made_in(client, tmp_path):
    objects = [
        text(text="HHHH", size=60, x=60, y=60, color="#ffffff"),
        box(x=50, y=50, w=200, h=100, color="#000000", fill="#000000"),
    ]
    png = render(edit(client, tmp_path, PAGE, objects))
    gray = Image.open(io.BytesIO(png)).convert("L").crop((70, 80, 230, 110))
    assert gray.getextrema()[1] >= 200  # white letters show on top of the black rectangle


def test_italic_text_leans(client, tmp_path):
    plain = ink_box(render(edit(client, tmp_path, PAGE, [text()])))
    italic = ink_box(render(edit(client, tmp_path, PAGE, [text(italic=True)])))
    assert (italic[2] - italic[0]) > (plain[2] - plain[0]) + 3


def test_underlined_text_has_a_line_below(client, tmp_path):
    plain = ink_box(render(edit(client, tmp_path, PAGE, [text(text="HH")])))
    underlined = ink_box(render(edit(client, tmp_path, PAGE, [text(text="HH", underline=True)])))
    assert underlined[3] >= plain[3] + 4


@pytest.mark.parametrize(
    ("align", "low", "high"),
    [("left", 49, 55), ("center", 99, 105), ("right", 149, 156)],
)
def test_alignment_follows_the_widest_line(client, tmp_path, align, low, high):
    objects = [text(text="HHHHHHHH\nH", size=20, x=50, y=50, align=align)]
    png = render(edit(client, tmp_path, PAGE, objects))
    region = (0, 74, 300, 100)  # only the second line
    left = region[0] + ink_in(png, region)[0]
    assert low <= left <= high


def test_edits_on_one_page_leave_the_others_alone(client, tmp_path):
    two_pages = pdf_of([(300, 300, 0), (300, 300, 0)])
    path = edit(client, tmp_path, two_pages, [line(page=2)])
    assert ink_box(render(path, 1)) is None
    assert ink_box(render(path, 2)) is not None


def test_a_zero_length_arrow_is_harmless(client, tmp_path):
    objects = [line("arrow", x2=50, y2=100), text(x=60, y=60)]
    assert ink_box(render(edit(client, tmp_path, PAGE, objects))) is not None


def test_a_drawing_alone_is_enough_to_save(client, tmp_path):
    assert ink_box(render(edit(client, tmp_path, PAGE, [box("ellipse")]))) is not None


def test_bad_shape_values_are_rejected(client):
    source = upload(client, PAGE)
    bad_objects = [
        line(width=0.1),
        line(width=41),
        line(color="red"),
        line(kind="curve"),
        box(fill="blue"),
        box(w=0),
        box(w=-5),
        pen([[1, 2]]),
        pen([[index, index] for index in range(2001)]),
        text(align="justify"),
    ]
    for bad in bad_objects:
        assert start(client, source["id"], [bad]).status_code == 422, bad


def test_a_shape_on_a_missing_page_is_refused(client):
    source = upload(client, PAGE)
    response = start(client, source["id"], [line(page=2)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_too_many_points_in_total_are_refused(client):
    source = upload(client, PAGE)
    strokes = [pen([[index % 300, index % 300] for index in range(2000)]) for _ in range(26)]  # 52,000 points
    response = start(client, source["id"], strokes)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_points"


def test_the_arrow_head_geometry():
    base, tip, left, right = arrow_geometry(0, 0, 100, 0, 2)
    assert base == pytest.approx((92.0, 0.0))
    assert tip == (100, 0)
    assert left == pytest.approx((92.0, 3.2))
    assert right == pytest.approx((92.0, -3.2))

    short_base, _tip, _left, _right = arrow_geometry(0, 0, 5, 0, 2)  # a head can't be longer than the arrow
    assert short_base == pytest.approx((0.0, 0.0))
    assert arrow_geometry(5, 5, 5, 5, 2) is None