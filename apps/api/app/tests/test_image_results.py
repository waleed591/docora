import io
import time

from PIL import Image
from pypdf import PdfWriter


def pdf_bytes(pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=200, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def png_bytes(size=(120, 80), color=(10, 120, 200)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, "PNG")
    return buffer.getvalue()


def upload(client, data: bytes, name: str, mime: str) -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def run(client, path: str, payload: dict) -> dict:
    started = client.post(path, json=payload)
    assert started.status_code == 202, started.text
    job_id = started.json()["id"]
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def test_a_zip_of_page_images_is_listed_and_every_image_is_served(client):
    source = upload(client, pdf_bytes(3), "doc.pdf", "application/pdf")
    job = run(client, "/api/tools/pdf-to-images", {"file_id": source["id"], "format": "png", "dpi": 72})

    listing = client.get(f"/api/jobs/{job['id']}/images")
    assert listing.status_code == 200
    assert [entry["name"] for entry in listing.json()["images"]] == [
        "doc-page-1.png",
        "doc-page-2.png",
        "doc-page-3.png",
    ]

    third = client.get(f"/api/jobs/{job['id']}/images/2")
    assert third.status_code == 200
    assert third.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(third.content)).format == "PNG"


def test_a_single_page_image_is_served_directly(client):
    source = upload(client, pdf_bytes(3), "doc.pdf", "application/pdf")
    job = run(
        client, "/api/tools/pdf-to-images", {"file_id": source["id"], "format": "jpg", "dpi": 72, "pages": "2"}
    )

    listing = client.get(f"/api/jobs/{job['id']}/images").json()["images"]
    assert [entry["name"] for entry in listing] == ["doc-page-2.jpg"]

    response = client.get(f"/api/jobs/{job['id']}/images/0")
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert response.content.startswith(b"\xff\xd8")


def test_a_converted_image_can_be_previewed(client):
    source = upload(client, png_bytes(), "pic.png", "image/png")
    job = run(client, "/api/tools/convert-image", {"file_ids": [source["id"]], "target": "webp"})

    response = client.get(f"/api/jobs/{job['id']}/images/0")
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/webp"


def test_a_zip_of_resized_images_lists_each_image(client):
    first = upload(client, png_bytes((200, 100)), "a.png", "image/png")
    second = upload(client, png_bytes((100, 100)), "b.png", "image/png")
    job = run(
        client,
        "/api/tools/resize-image",
        {"file_ids": [first["id"], second["id"]], "mode": "percent", "percent": 50},
    )
    listing = client.get(f"/api/jobs/{job['id']}/images").json()["images"]
    assert [entry["name"] for entry in listing] == ["a-resized.png", "b-resized.png"]


def test_a_zip_of_pdfs_has_no_image_preview(client):
    source = upload(client, pdf_bytes(3), "doc.pdf", "application/pdf")
    job = run(client, "/api/tools/split-pdf", {"file_id": source["id"], "mode": "each"})

    for path in ("images", "images/0"):
        response = client.get(f"/api/jobs/{job['id']}/{path}")
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "not_previewable"


def test_a_pdf_result_is_not_an_image_result(client):
    source = upload(client, pdf_bytes(2), "doc.pdf", "application/pdf")
    job = run(client, "/api/tools/rotate-pdf", {"file_id": source["id"], "angle": 90})

    response = client.get(f"/api/jobs/{job['id']}/images")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "not_previewable"


def test_an_image_beyond_the_end_is_404(client):
    source = upload(client, pdf_bytes(3), "doc.pdf", "application/pdf")
    job = run(client, "/api/tools/pdf-to-images", {"file_id": source["id"], "format": "png", "dpi": 72})

    response = client.get(f"/api/jobs/{job['id']}/images/9")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "invalid_image"


def test_an_unknown_job_has_no_images(client):
    assert client.get(f"/api/jobs/{'0' * 32}/images").status_code == 404
    assert client.get(f"/api/jobs/{'0' * 32}/images/0").status_code == 404