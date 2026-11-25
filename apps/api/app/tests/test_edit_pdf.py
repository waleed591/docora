import io
import time

from PIL import Image, ImageChops, ImageStat
from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError
from app.engines.edit_pdf import hex_to_rgb, normalize_text, validate_output
from app.engines.render import render_thumbnail_png


def pdf_of(pages: list[tuple[int, int, int]]) -> bytes:
    """A real PDF with one page per (width, height, rotation)."""
    writer = PdfWriter()
    for width, height, rotation in pages:
        page = writer.add_blank_page(width=width, height=height)
        if rotation:
            page.rotate(rotation)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(client, data: bytes, name: str = "doc.pdf", mime: str = "application/pdf") -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def text(**overrides) -> dict:
    base = {"type": "text", "page": 1, "x": 100, "y": 50, "text": "H", "size": 40, "color": "#000000", "bold": False}
    return {**base, **overrides}


def start(client, file_id: str, objects: list[dict]):
    return client.post("/api/tools/edit-pdf", json={"file_id": file_id, "objects": objects})


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def edit(client, tmp_path, pdf: bytes, objects: list[dict]):
    """Edit a PDF and return the saved file's path."""
    source = upload(client, pdf)
    started = start(client, source["id"], objects)
    assert started.status_code == 202, started.text
    job = finish(client, started.json()["id"])
    assert job["status"] == "succeeded", job
    path = tmp_path / "edited.pdf"
    path.write_bytes(client.get(job["download_url"]).content)
    return path


def render(path, page: int = 1, longest: int = 300) -> bytes:
    return render_thumbnail_png(path, page, longest)


def ink_box(png: bytes):
    """The bounding box of everything that isn't blank page, or None for a blank page."""
    gray = Image.open(io.BytesIO(png)).convert("L")
    return ImageChops.invert(gray).point(lambda value: 255 if value > 100 else 0).getbbox()


def ink_amount(png: bytes) -> float:
    gray = Image.open(io.BytesIO(png)).convert("L")
    return 255 * gray.width * gray.height - ImageStat.Stat(gray).sum[0]


def test_text_lands_where_it_was_placed(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text()])
    left, top, right, bottom = ink_box(render(path))
    # An H of size 40 at x=100, y=50: its baseline is 50 + 0.947 * 40 = 87.9 points from the top,
    # and its capital height is about 28.7 points.
    assert 100 <= left <= 107
    assert 57 <= top <= 61
    assert 86 <= bottom <= 90
    assert right > left


def test_a_rotated_page_uses_the_coordinates_you_see(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(200, 300, 90)]), [text(x=20, y=20)])
    png = render(path)
    assert Image.open(io.BytesIO(png)).size == (300, 200)  # the page is shown on its side
    left, top, _right, bottom = ink_box(png)
    assert 21 <= left <= 26
    assert 27 <= top <= 31
    assert 56 <= bottom <= 60


def test_pages_that_are_not_edited_are_left_alone(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0), (200, 300, 90)]), [text()])
    reader = PdfReader(str(path))
    assert len(reader.pages) == 2
    assert reader.pages[0].rotation == 0
    assert reader.pages[1].rotation == 90  # untouched, so its own rotation is still there
    assert ink_box(render(path, 2)) is None


def test_the_chosen_colour_is_used(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(color="#ff0000")])
    red, green, _blue = Image.open(io.BytesIO(render(path))).convert("RGB").getextrema()
    assert red[0] >= 200  # red is full everywhere
    assert green[0] <= 60  # and the text itself has no green in it


def test_bold_text_is_heavier(client, tmp_path):
    plain = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="Hello World", size=30)])
    plain_ink = ink_amount(render(plain))
    bold = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="Hello World", size=30, bold=True)])
    assert ink_amount(render(bold)) > plain_ink * 1.1


def test_several_lines_stack_downwards(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="H\nH", size=20, x=50, y=50)])
    _left, top, _right, bottom = ink_box(render(path))
    assert 52 <= top <= 57  # the first line
    assert 91 <= bottom <= 95  # the second line sits 24 points lower


def test_blank_lines_keep_their_height(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="H\n\nH", size=20, x=50, y=50)])
    _left, _top, _right, bottom = ink_box(render(path))
    assert 115 <= bottom <= 119  # the third line sits 48 points lower


def test_text_on_several_pages(client, tmp_path):
    objects = [text(page=1), text(page=2, x=60, y=60)]
    path = edit(client, tmp_path, pdf_of([(300, 300, 0), (300, 300, 0)]), objects)
    assert ink_box(render(path, 1)) is not None
    assert ink_box(render(path, 2)) is not None


def test_the_added_text_is_real_searchable_text(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="Hello there", size=20)])
    assert "Hello there" in PdfReader(str(path)).pages[0].extract_text()


def test_empty_text_boxes_are_left_out(client, tmp_path):
    path = edit(client, tmp_path, pdf_of([(300, 300, 0)]), [text(text="   \n "), text(page=1, x=10, y=10)])
    assert ink_box(render(path)) is not None


def test_only_empty_text_boxes_is_refused(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    response = start(client, source["id"], [text(text="  "), text(text="")])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "nothing_to_save"


def test_text_the_font_cannot_draw_is_refused(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    response = start(client, source["id"], [text(text="\u673a\u5bc6")])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "unsupported_characters"


def test_control_characters_are_refused(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    response = start(client, source["id"], [text(text="bad\x07text")])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "unsupported_characters"


def test_a_page_beyond_the_end_is_refused(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    response = start(client, source["id"], [text(page=2)])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_bad_values_are_rejected(client):
    source = upload(client, pdf_of([(300, 300, 0)]))
    bad_objects = [
        text(size=3),
        text(size=201),
        text(color="red"),
        text(text="x" * 5001),
        text(page=0),
        {**text(), "type": "image"},
    ]
    for bad in bad_objects:
        assert start(client, source["id"], [bad]).status_code == 422, bad
    assert start(client, source["id"], []).status_code == 422


def test_an_image_is_refused(client):
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), "white").save(buffer, "PNG")
    image = upload(client, buffer.getvalue(), "p.png", "image/png")
    response = start(client, image["id"], [text()])
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_an_unknown_file_is_404(client):
    assert start(client, "0" * 32, [text()]).status_code == 404


def test_a_file_that_fails_its_check_is_never_offered(client, monkeypatch):
    def refuse(*_args, **_kwargs):
        raise AppError("export_invalid", "The edited PDF didn't pass its integrity check.", 422)

    monkeypatch.setattr("app.api.edit_tools.validate_output", refuse)
    source = upload(client, pdf_of([(300, 300, 0)]))
    started = start(client, source["id"], [text()])
    assert started.status_code == 202
    job = finish(client, started.json()["id"])
    assert job["status"] == "failed"
    assert job["error_code"] == "export_invalid"
    assert job["download_url"] is None
    assert client.get(f"/api/jobs/{job['id']}/download").status_code == 409


def test_validate_output_catches_a_wrong_page_count(tmp_path):
    path = tmp_path / "two.pdf"
    path.write_bytes(pdf_of([(300, 300, 0), (300, 300, 0)]))
    validate_output(path, 2, [1])  # a correct file passes
    try:
        validate_output(path, 3, [1])
    except AppError as error:
        assert error.code == "export_invalid"
    else:
        raise AssertionError("a file with the wrong number of pages should not pass")


def test_normalize_text():
    assert normalize_text("a\r\nb\rc\td") == "a\nb\nc    d"


def test_hex_to_rgb():
    assert hex_to_rgb("#ff8000") == (1.0, 128 / 255, 0.0)