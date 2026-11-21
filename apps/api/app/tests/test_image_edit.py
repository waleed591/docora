import io
import os
import time
import zipfile

from PIL import Image

from app.engines import image_edit


def noisy(size=(500, 500), mode="RGB") -> Image.Image:
    """Random pixels, which compress badly and so give the compressor room to work."""
    return Image.frombytes(mode, size, os.urandom(size[0] * size[1] * len(mode)))


def encoded(image: Image.Image, fmt: str, **options) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, fmt, **options)
    return buffer.getvalue()


def flat(size=(400, 200), color=(10, 120, 200)) -> bytes:
    return encoded(Image.new("RGB", size, color), "PNG")


def upload(client, data: bytes, name: str) -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})
    assert response.status_code == 201, response.text
    return response.json()


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 30
    while time.time() < deadline:
        body = client.get(f"/api/jobs/{job_id}").json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.05)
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


def result_image(client, job: dict) -> Image.Image:
    return Image.open(io.BytesIO(client.get(job["download_url"]).content))


# ---------- compress ----------


def test_compress_jpeg_makes_a_noisy_photo_smaller(client):
    source = upload(client, encoded(noisy(), "JPEG", quality=95), "photo.jpg")
    job = run(client, "/api/tools/compress-image", {"file_ids": [source["id"]], "level": "strong"})
    assert job["result_name"] == "photo-compressed.jpg"
    assert job["result_size"] < source["size"]

    download = client.get(job["download_url"])
    assert download.headers["content-type"] == "image/jpeg"
    image = Image.open(io.BytesIO(download.content))
    assert image.format == "JPEG"
    assert image.size == (500, 500)


def test_compress_png_with_transparency_keeps_it(client):
    picture = noisy((200, 200), "RGB").convert("RGBA")  # noisy colours, fully opaque
    picture.paste((0, 0, 0, 0), (0, 0, 50, 50))  # a fully transparent corner
    source = upload(client, encoded(picture, "PNG"), "logo.png")

    job = run(client, "/api/tools/compress-image", {"file_ids": [source["id"]], "level": "strong"})
    assert job["result_size"] < source["size"]

    image = result_image(client, job).convert("RGBA")
    assert image.getpixel((10, 10))[3] < 16
    assert image.getpixel((150, 150))[3] > 200


def test_compress_webp_is_smaller(client):
    source = upload(client, encoded(noisy((400, 400)), "WEBP", quality=100), "pic.webp")
    job = run(client, "/api/tools/compress-image", {"file_ids": [source["id"]], "level": "strong"})
    assert job["result_name"] == "pic-compressed.webp"
    assert job["result_size"] < source["size"]
    assert result_image(client, job).format == "WEBP"


def test_compress_fails_clearly_when_nothing_gets_smaller(client, monkeypatch):
    monkeypatch.setattr(image_edit, "_encode", lambda *args, **kwargs: b"x" * 10_000_000)
    source = upload(client, encoded(noisy((200, 200)), "JPEG", quality=90), "a.jpg")
    job = run_expecting_failure(client, "/api/tools/compress-image", {"file_ids": [source["id"]]})
    assert job["error_code"] == "already_optimised"


def test_images_that_cannot_shrink_are_returned_unchanged_in_a_batch(client, monkeypatch):
    real_encode = image_edit._encode

    def fake_encode(image, kind, quality, quantize=False):
        if image.size == (64, 64):
            return b"x" * 10_000_000  # pretend this one cannot be made smaller
        return real_encode(image, kind, quality, quantize)

    monkeypatch.setattr(image_edit, "_encode", fake_encode)

    big = upload(client, encoded(noisy((500, 500)), "JPEG", quality=95), "photo.jpg")
    small_bytes = encoded(noisy((64, 64)), "JPEG", quality=90)
    small = upload(client, small_bytes, "small.jpg")

    job = run(client, "/api/tools/compress-image", {"file_ids": [big["id"], small["id"]], "level": "strong"})
    archive = zipfile.ZipFile(io.BytesIO(client.get(job["download_url"]).content))
    assert sorted(archive.namelist()) == ["photo-compressed.jpg", "small-compressed.jpg"]
    assert archive.read("small-compressed.jpg") == small_bytes
    assert len(archive.read("photo-compressed.jpg")) < big["size"]


def test_compress_rejects_a_pdf(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post("/api/tools/compress-image", json={"file_ids": [pdf["id"]]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_compress_unknown_file_is_404(client):
    assert client.post("/api/tools/compress-image", json={"file_ids": ["0" * 32]}).status_code == 404


# ---------- resize ----------


def test_resize_by_percent(client):
    source = upload(client, flat(), "pic.png")
    job = run(client, "/api/tools/resize-image", {"file_ids": [source["id"]], "mode": "percent", "percent": 50})
    assert job["result_name"] == "pic-resized.png"
    assert result_image(client, job).size == (200, 100)


def test_resize_by_width_keeps_the_shape(client):
    source = upload(client, flat(), "pic.png")
    job = run(client, "/api/tools/resize-image", {"file_ids": [source["id"]], "mode": "width", "width": 100})
    assert result_image(client, job).size == (100, 50)


def test_resize_by_height_keeps_the_shape(client):
    source = upload(client, flat(), "pic.png")
    job = run(client, "/api/tools/resize-image", {"file_ids": [source["id"]], "mode": "height", "height": 100})
    assert result_image(client, job).size == (200, 100)


def test_resize_to_an_exact_size(client):
    source = upload(client, flat(), "pic.png")
    job = run(
        client,
        "/api/tools/resize-image",
        {"file_ids": [source["id"]], "mode": "exact", "width": 120, "height": 80},
    )
    assert result_image(client, job).size == (120, 80)


def test_resize_keeps_the_format(client):
    source = upload(client, encoded(Image.new("RGB", (300, 300), (200, 50, 50)), "JPEG"), "photo.jpg")
    job = run(client, "/api/tools/resize-image", {"file_ids": [source["id"]], "mode": "percent", "percent": 50})
    assert job["result_name"] == "photo-resized.jpg"
    image = result_image(client, job)
    assert image.format == "JPEG"
    assert image.size == (150, 150)


def test_resize_needs_the_size_for_its_mode(client):
    source = upload(client, flat(), "pic.png")
    bad_requests = [
        {"mode": "percent"},
        {"mode": "width"},
        {"mode": "height"},
        {"mode": "exact", "width": 100},
        {"mode": "exact", "height": 100},
    ]
    for extra in bad_requests:
        response = client.post("/api/tools/resize-image", json={"file_ids": [source["id"]], **extra})
        assert response.status_code == 400, extra
        assert response.json()["error"]["code"] == "invalid_size", extra


def test_resize_refuses_enormous_output(client):
    source = upload(client, flat((100, 100)), "pic.png")
    job = run_expecting_failure(
        client,
        "/api/tools/resize-image",
        {"file_ids": [source["id"]], "mode": "exact", "width": 15000, "height": 15000},
    )
    assert job["error_code"] == "resize_too_large"


def test_resize_several_images_gives_a_zip_with_unique_names(client):
    first = upload(client, flat((200, 100)), "a.png")
    second = upload(client, flat((100, 100)), "a.png")
    job = run(
        client,
        "/api/tools/resize-image",
        {"file_ids": [first["id"], second["id"]], "mode": "percent", "percent": 50},
    )
    archive = zipfile.ZipFile(io.BytesIO(client.get(job["download_url"]).content))
    assert sorted(archive.namelist()) == ["a-resized-2.png", "a-resized.png"]
    assert Image.open(io.BytesIO(archive.read("a-resized.png"))).size == (100, 50)
    assert Image.open(io.BytesIO(archive.read("a-resized-2.png"))).size == (50, 50)


def test_resize_rejects_a_pdf(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post(
        "/api/tools/resize-image", json={"file_ids": [pdf["id"]], "mode": "percent", "percent": 50}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


# ---------- crop ----------


def test_crop_takes_the_chosen_area(client):
    picture = Image.new("RGB", (200, 100), (255, 0, 0))
    picture.paste((0, 0, 255), (100, 0, 200, 100))  # left half red, right half blue
    source = upload(client, encoded(picture, "PNG"), "halves.png")

    job = run(
        client,
        "/api/tools/crop-image",
        {"file_id": source["id"], "x": 100, "y": 0, "width": 100, "height": 100},
    )
    assert job["result_name"] == "halves-cropped.png"
    image = result_image(client, job)
    assert image.size == (100, 100)
    assert image.convert("RGB").getpixel((50, 50)) == (0, 0, 255)


def test_crop_outside_the_image_is_refused(client):
    source = upload(client, flat((200, 100)), "pic.png")
    for area in (
        {"x": 150, "y": 0, "width": 100, "height": 50},
        {"x": 0, "y": 80, "width": 50, "height": 50},
    ):
        response = client.post("/api/tools/crop-image", json={"file_id": source["id"], **area})
        assert response.status_code == 400, area
        assert response.json()["error"]["code"] == "invalid_crop", area


def test_crop_uses_the_orientation_the_user_sees(client):
    picture = Image.new("RGB", (200, 100), (30, 160, 90))
    exif = Image.Exif()
    exif[0x0112] = 6  # displayed rotated, so it looks 100 wide and 200 tall
    source = upload(client, encoded(picture, "JPEG", exif=exif), "phone.jpg")

    job = run(
        client,
        "/api/tools/crop-image",
        {"file_id": source["id"], "x": 0, "y": 0, "width": 100, "height": 200},
    )
    assert result_image(client, job).size == (100, 200)

    response = client.post(
        "/api/tools/crop-image",
        json={"file_id": source["id"], "x": 0, "y": 0, "width": 200, "height": 100},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_crop"


def test_crop_rejects_a_pdf(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post(
        "/api/tools/crop-image", json={"file_id": pdf["id"], "x": 0, "y": 0, "width": 10, "height": 10}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_crop_unknown_file_is_404(client):
    response = client.post(
        "/api/tools/crop-image", json={"file_id": "0" * 32, "x": 0, "y": 0, "width": 10, "height": 10}
    )
    assert response.status_code == 404