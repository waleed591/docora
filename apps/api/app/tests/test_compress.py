import io
import os
import time

from PIL import Image
from pypdf import PdfReader


def noisy_image_pdf() -> bytes:
    """A real PDF holding a large noisy photo, which compresses well."""
    image = Image.frombytes("RGB", (700, 700), os.urandom(700 * 700 * 3))
    buffer = io.BytesIO()
    image.save(buffer, "PDF", resolution=100.0)
    return buffer.getvalue()


def upload_pdf(client, data: bytes) -> dict:
    response = client.post("/api/uploads", files={"file": ("scan.pdf", data, "application/pdf")})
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


def test_compress_makes_an_image_heavy_pdf_smaller(client):
    source = upload_pdf(client, noisy_image_pdf())
    response = client.post(
        "/api/tools/compress-pdf", json={"file_id": source["id"], "level": "strong"}
    )
    assert response.status_code == 202
    job = finish(client, response.json()["id"])

    assert job["status"] == "succeeded", job
    assert job["result_name"] == "scan-compressed.pdf"
    assert job["result_size"] < source["size"]

    download = client.get(job["download_url"])
    assert download.headers["content-type"] == "application/pdf"
    assert len(download.content) == job["result_size"]
    assert len(PdfReader(io.BytesIO(download.content)).pages) == 1


def test_invalid_level_is_rejected(client):
    source = upload_pdf(client, noisy_image_pdf())
    response = client.post(
        "/api/tools/compress-pdf", json={"file_id": source["id"], "level": "ultra"}
    )
    assert response.status_code == 422


def test_compress_rejects_non_pdf(client):
    import base64

    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
    )
    png_id = client.post("/api/uploads", files={"file": ("p.png", png, "image/png")}).json()["id"]
    response = client.post("/api/tools/compress-pdf", json={"file_id": png_id, "level": "low"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_compress_unknown_file_is_404(client):
    response = client.post("/api/tools/compress-pdf", json={"file_id": "0" * 32})
    assert response.status_code == 404