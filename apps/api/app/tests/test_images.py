import io
import time
import zipfile

from PIL import Image
from pypdf import PdfReader


def image_bytes(fmt: str, size=(300, 150), mode="RGB", color=(200, 30, 30)) -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, size, color).save(buffer, fmt)
    return buffer.getvalue()


def upload(client, data: bytes, name: str) -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})
    assert response.status_code == 201, response.text
    return response.json()


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 20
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


# ---------- image conversion ----------


def test_transparent_png_becomes_jpeg_on_white(client):
    source = upload(client, image_bytes("PNG", mode="RGBA", color=(255, 0, 0, 0)), "logo.png")
    job = run(client, "/api/tools/convert-image", {"file_ids": [source["id"]], "target": "jpeg"})
    assert job["result_name"] == "logo.jpg"

    result = Image.open(io.BytesIO(client.get(job["download_url"]).content))
    assert result.format == "JPEG"
    assert result.mode == "RGB"
    assert all(channel > 240 for channel in result.getpixel((10, 10)))


def test_jpeg_converts_to_png(client):
    source = upload(client, image_bytes("JPEG"), "photo.jpg")
    job = run(client, "/api/tools/convert-image", {"file_ids": [source["id"]], "target": "png"})
    assert job["result_name"] == "photo.png"
    assert client.get(job["download_url"]).content.startswith(b"\x89PNG")


def test_png_converts_to_webp(client):
    source = upload(client, image_bytes("PNG"), "pic.png")
    job = run(client, "/api/tools/convert-image", {"file_ids": [source["id"]], "target": "webp"})
    result = Image.open(io.BytesIO(client.get(job["download_url"]).content))
    assert result.format == "WEBP"


def test_several_images_come_back_as_a_zip_with_unique_names(client):
    first = upload(client, image_bytes("PNG"), "a.png")
    second = upload(client, image_bytes("PNG"), "a.png")
    job = run(
        client, "/api/tools/convert-image", {"file_ids": [first["id"], second["id"]], "target": "jpeg"}
    )
    archive = zipfile.ZipFile(io.BytesIO(client.get(job["download_url"]).content))
    assert sorted(archive.namelist()) == ["a-2.jpg", "a.jpg"]


def test_convert_rejects_a_pdf(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post("/api/tools/convert-image", json={"file_ids": [pdf["id"]], "target": "png"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_damaged_image_is_rejected_at_upload(client):
    response = client.post(
        "/api/uploads",
        files={"file": ("broken.png", b"\x89PNG\r\n\x1a\nthis is not really a png", "image/png")},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "image_damaged"


# ---------- images to PDF ----------


def page_sizes(data: bytes) -> list[tuple[float, float]]:
    reader = PdfReader(io.BytesIO(data))
    return [(float(p.mediabox.width), float(p.mediabox.height)) for p in reader.pages]


def test_images_to_pdf_keeps_each_image_shape(client):
    wide = upload(client, image_bytes("PNG", size=(300, 150)), "wide.png")
    tall = upload(client, image_bytes("JPEG", size=(150, 300)), "tall.jpg")
    job = run(client, "/api/tools/images-to-pdf", {"file_ids": [wide["id"], tall["id"]]})
    assert job["result_name"] == "images.pdf"

    sizes = page_sizes(client.get(job["download_url"]).content)
    assert len(sizes) == 2
    assert abs(sizes[0][0] / sizes[0][1] - 2.0) < 0.05
    assert abs(sizes[1][0] / sizes[1][1] - 0.5) < 0.05


def test_images_to_pdf_a4_mode_uses_a4_pages(client):
    wide = upload(client, image_bytes("PNG", size=(400, 200)), "wide.png")
    job = run(client, "/api/tools/images-to-pdf", {"file_ids": [wide["id"]], "page_size": "a4"})
    assert job["result_name"] == "wide.pdf"

    sizes = page_sizes(client.get(job["download_url"]).content)
    assert len(sizes) == 1
    assert abs(sizes[0][0] / sizes[0][1] - 1.414) < 0.01  # landscape A4


def test_images_to_pdf_rejects_a_pdf(client, make_pdf):
    pdf = upload(client, make_pdf(), "doc.pdf")
    response = client.post("/api/tools/images-to-pdf", json={"file_ids": [pdf["id"]]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


# ---------- PDF to images ----------


def test_pdf_to_png_makes_a_zip_with_one_image_per_page(client, make_pdf):
    source = upload(client, make_pdf(pages=3, width=300), "doc.pdf")
    job = run(client, "/api/tools/pdf-to-images", {"file_id": source["id"], "format": "png", "dpi": 72})
    assert job["result_name"] == "doc-images.zip"

    archive = zipfile.ZipFile(io.BytesIO(client.get(job["download_url"]).content))
    assert archive.namelist() == ["doc-page-1.png", "doc-page-2.png", "doc-page-3.png"]
    first = Image.open(io.BytesIO(archive.read("doc-page-1.png")))
    assert first.size == (300, 200)  # 300 x 200 pt at 72 DPI is 1 pixel per point


def test_single_page_comes_back_as_a_plain_jpg(client, make_pdf):
    source = upload(client, make_pdf(pages=3, width=300), "doc.pdf")
    job = run(
        client,
        "/api/tools/pdf-to-images",
        {"file_id": source["id"], "format": "jpg", "dpi": 72, "pages": "2"},
    )
    assert job["result_name"] == "doc-page-2.jpg"
    data = client.get(job["download_url"]).content
    assert data.startswith(b"\xff\xd8")
    assert Image.open(io.BytesIO(data)).size == (300, 200)


def test_higher_dpi_gives_a_bigger_image(client, make_pdf):
    source = upload(client, make_pdf(pages=1, width=300), "doc.pdf")
    job = run(
        client, "/api/tools/pdf-to-images", {"file_id": source["id"], "format": "png", "dpi": 150}
    )
    width, height = Image.open(io.BytesIO(client.get(job["download_url"]).content)).size
    assert abs(width - 625) <= 1
    assert abs(height - 417) <= 1


def test_pdf_to_images_rejects_a_bad_page_range(client, make_pdf):
    source = upload(client, make_pdf(pages=3), "doc.pdf")
    response = client.post("/api/tools/pdf-to-images", json={"file_id": source["id"], "pages": "9"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_range"


def test_pdf_to_images_rejects_an_image(client):
    source = upload(client, image_bytes("PNG"), "pic.png")
    response = client.post("/api/tools/pdf-to-images", json={"file_id": source["id"]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"