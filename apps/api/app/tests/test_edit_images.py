import io

import pytest
from PIL import Image

from app.engines.edit_pdf import crop_box, fit_resolution
from app.tests.test_edit_pdf import edit, ink_box, pdf_of, render, start, text, upload
from app.tests.test_edit_shapes import box, pixel

PAGE = pdf_of([(300, 300, 0)])  # 300 x 300 points, drawn at one pixel per point
RED = (255, 0, 0)
BLUE = (0, 0, 255)


def encoded(image: Image.Image, fmt: str = "PNG", **options) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, fmt, **options)
    return buffer.getvalue()


def solid(size: tuple[int, int], colour: tuple[int, int, int]) -> bytes:
    return encoded(Image.new("RGB", size, colour))


def split(size: tuple[int, int], first: tuple[int, int, int], second: tuple[int, int, int], vertical: bool = False) -> Image.Image:
    """Two halves: left and right, or top and bottom when vertical."""
    image = Image.new("RGB", size, first)
    area = (0, size[1] // 2, size[0], size[1]) if vertical else (size[0] // 2, 0, size[0], size[1])
    image.paste(second, area)
    return image


def add_image(client, data: bytes, name: str = "img.png", mime: str = "image/png") -> str:
    return upload(client, data, name, mime)["id"]


def picture(file_id: str, **overrides) -> dict:
    base = {"type": "image", "page": 1, "x": 50, "y": 60, "w": 100, "h": 50, "rotation": 0, "file_id": file_id, "crop": [0, 0, 0, 0]}
    return {**base, **overrides}


def is_red(colour: tuple[int, int, int]) -> bool:
    return colour[0] > 200 and colour[2] < 80


def is_blue(colour: tuple[int, int, int]) -> bool:
    return colour[2] > 200 and colour[0] < 80


def test_an_image_is_drawn_where_it_was_placed(client, tmp_path):
    file_id = add_image(client, solid((40, 20), (20, 20, 220)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id)]))
    left, top, right, bottom = ink_box(png)
    assert 49 <= left <= 52 and 149 <= right <= 152
    assert 59 <= top <= 62 and 109 <= bottom <= 112
    assert pixel(png, 100, 85)[2] > 180


def test_a_quarter_turn_swaps_the_shape(client, tmp_path):
    file_id = add_image(client, solid((40, 20), (20, 20, 20)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id, x=100, y=100, w=100, h=50, rotation=90)]))
    left, top, right, bottom = ink_box(png)  # centred on (150, 125), so now 50 wide and 100 tall
    assert 123 <= left <= 127 and 173 <= right <= 177
    assert 73 <= top <= 77 and 173 <= bottom <= 177


def test_a_diagonal_turn(client, tmp_path):
    file_id = add_image(client, solid((20, 20), (20, 20, 20)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id, x=100, y=100, w=100, h=100, rotation=45)]))
    left, top, right, bottom = ink_box(png)  # half the diagonal is about 70.7 points
    assert 76 <= left <= 83 and 217 <= right <= 224
    assert 76 <= top <= 83 and 217 <= bottom <= 224


def test_positive_rotation_turns_clockwise(client, tmp_path):
    file_id = add_image(client, encoded(split((100, 20), RED, BLUE)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id, x=100, y=140, w=100, h=20, rotation=90)]))
    assert is_red(pixel(png, 150, 110))  # the left end has swung up to the top
    assert is_blue(pixel(png, 150, 190))


def test_negative_rotation_turns_anticlockwise(client, tmp_path):
    file_id = add_image(client, encoded(split((100, 20), RED, BLUE)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id, x=100, y=140, w=100, h=20, rotation=-90)]))
    assert is_red(pixel(png, 150, 190))  # the left end has swung down to the bottom
    assert is_blue(pixel(png, 150, 110))


def test_transparent_areas_show_what_is_beneath(client, tmp_path):
    hole = Image.new("RGBA", (100, 100), (255, 0, 0, 255))
    hole.paste((255, 255, 255, 0), (30, 30, 70, 70))
    file_id = add_image(client, encoded(hole))
    objects = [
        box("rect", x=50, y=50, w=200, h=200, color="#000000", fill="#000000"),
        picture(file_id, x=100, y=100, w=100, h=100),
    ]
    png = render(edit(client, tmp_path, PAGE, objects))
    assert all(channel < 60 for channel in pixel(png, 150, 150))  # the black rectangle shows through the hole
    assert is_red(pixel(png, 105, 150))


def test_a_photo_is_embedded_as_a_jpeg(client, tmp_path):
    file_id = add_image(client, encoded(split((100, 50), RED, BLUE), "JPEG", quality=95), "photo.jpg", "image/jpeg")
    path = edit(client, tmp_path, PAGE, [picture(file_id)])
    assert b"DCTDecode" in path.read_bytes()
    png = render(path)
    assert is_red(pixel(png, 70, 85))
    assert is_blue(pixel(png, 130, 85))


def test_a_webp_image_works(client, tmp_path):
    file_id = add_image(client, encoded(split((100, 50), RED, BLUE), "WEBP", lossless=True), "pic.webp", "image/webp")
    png = render(edit(client, tmp_path, PAGE, [picture(file_id)]))
    assert is_red(pixel(png, 70, 85))
    assert is_blue(pixel(png, 130, 85))


@pytest.mark.parametrize(
    ("crop", "expected"),
    [([0, 0, 0.5, 0], "red"), ([0.5, 0, 0, 0], "blue")],
    ids=["right half removed", "left half removed"],
)
def test_cropping_keeps_the_chosen_part(client, tmp_path, crop, expected):
    file_id = add_image(client, encoded(split((100, 50), RED, BLUE)))
    png = render(edit(client, tmp_path, PAGE, [picture(file_id, crop=crop)]))
    check = is_red if expected == "red" else is_blue
    assert check(pixel(png, 60, 85)) and check(pixel(png, 140, 85))  # the whole box is now one colour


def test_the_same_image_can_be_placed_twice(client, tmp_path):
    file_id = add_image(client, solid((20, 20), BLUE))
    objects = [picture(file_id, x=20, y=20, w=60, h=60), picture(file_id, x=200, y=200, w=60, h=60)]
    png = render(edit(client, tmp_path, PAGE, objects))
    assert is_blue(pixel(png, 50, 50))
    assert is_blue(pixel(png, 230, 230))


def test_images_and_shapes_stack_in_the_order_given(client, tmp_path):
    file_id = add_image(client, solid((20, 20), BLUE))
    image = picture(file_id, x=100, y=100, w=100, h=100)
    square = box("rect", x=150, y=150, w=100, h=100, color="#ff0000", fill="#ff0000")
    over = render(edit(client, tmp_path, PAGE, [image, square]))
    assert is_red(pixel(over, 175, 175))  # the rectangle was made last, so it is on top
    under = render(edit(client, tmp_path, PAGE, [square, image]))
    assert is_blue(pixel(under, 175, 175))


def test_text_stays_above_images(client, tmp_path):
    file_id = add_image(client, solid((20, 10), (0, 0, 0)))
    objects = [text(text="HHHH", size=60, x=60, y=60, color="#ffffff"), picture(file_id, x=50, y=50, w=200, h=100)]
    png = render(edit(client, tmp_path, PAGE, objects))
    gray = Image.open(io.BytesIO(png)).convert("L").crop((70, 80, 230, 110))
    assert gray.getextrema()[1] >= 200  # white letters show on top of the black image


def test_an_image_on_one_page_leaves_the_others_alone(client, tmp_path):
    file_id = add_image(client, solid((20, 20), BLUE))
    path = edit(client, tmp_path, pdf_of([(300, 300, 0), (300, 300, 0)]), [picture(file_id, page=2)])
    assert ink_box(render(path, 1)) is None
    assert ink_box(render(path, 2)) is not None


def test_an_unknown_image_is_404(client):
    source = upload(client, PAGE)
    assert start(client, source["id"], [picture("0" * 32)]).status_code == 404


def test_a_pdf_cannot_be_used_as_an_image(client):
    source = upload(client, PAGE)
    other = upload(client, pdf_of([(100, 100, 0)]), "other.pdf")
    response = start(client, source["id"], [picture(other["id"])])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_bad_image_values_are_rejected(client):
    source = upload(client, PAGE)
    file_id = add_image(client, solid((20, 20), BLUE))
    bad_objects = [
        picture(file_id, w=0),
        picture(file_id, h=0.5),
        picture(file_id, rotation=361),
        picture(file_id, crop=[0.6, 0, 0.5, 0]),
        picture(file_id, crop=[-0.1, 0, 0, 0]),
        picture(file_id, crop=[0, 0, 0, 0.95]),
        picture(file_id, crop=[0, 0, 0]),
        {key: value for key, value in picture(file_id).items() if key != "file_id"},
        picture(""),
    ]
    for bad in bad_objects:
        assert start(client, source["id"], [bad]).status_code == 422, bad


def test_too_many_images_are_refused(client):
    source = upload(client, PAGE)
    file_id = add_image(client, solid((20, 20), BLUE))
    response = start(client, source["id"], [picture(file_id)] * 51)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_images"


def test_too_many_different_images_are_refused(client):
    source = upload(client, PAGE)
    ids = [add_image(client, solid((20, 20), BLUE), f"{number}.png") for number in range(21)]
    response = start(client, source["id"], [picture(file_id) for file_id in ids])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_images"


def test_an_image_on_a_missing_page_is_refused(client):
    source = upload(client, PAGE)
    file_id = add_image(client, solid((20, 20), BLUE))
    response = start(client, source["id"], [picture(file_id, page=2)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_crop_box():
    assert crop_box((100, 50), (0.1, 0.2, 0.3, 0.0)) == (10, 10, 70, 50)
    assert crop_box((100, 50), (0, 0, 0, 0)) == (0, 0, 100, 50)
    assert crop_box((1, 1), (0.9, 0.9, 0, 0)) == (0, 0, 1, 1)  # a tiny image never crops to nothing


def test_fit_resolution():
    assert fit_resolution(3000, 2000, 72, 48) == (300, 200)  # reduced to about 300 DPI at its placed size
    assert fit_resolution(100, 100, 400, 400) == (100, 100)  # never enlarged
    assert fit_resolution(4000, 10, 1, 1) == (4, 0 + 1)  # never below one pixel