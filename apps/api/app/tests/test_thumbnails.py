import io
import time

from PIL import Image
from pypdf import PdfWriter


def pdf_bytes(widths: list[int]) -> bytes:
    """A real PDF whose page widths identify each page. Every page is 200 points tall."""
    writer = PdfWriter()
    for width in widths:
        writer.add_blank_page(width=width, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(client, data: bytes) -> dict:
    response = client.post("/api/uploads", files={"file": ("doc.pdf", data, "application/pdf")})
    assert response.status_code == 201, response.text
    return response.json()


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def rotate(client, widths: list[int], angle: int) -> dict:
    source = upload(client, pdf_bytes(widths))
    started = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": angle})
    return finish(client, started.json()["id"])


def test_thumbnail_info_counts_the_pages(client):
    job = rotate(client, [100, 100, 100], 90)
    response = client.get(f"/api/jobs/{job['id']}/thumbnails")
    assert response.status_code == 200
    assert response.json() == {"pages": 3}


def test_a_thumbnail_is_a_png_scaled_to_its_page(client):
    job = rotate(client, [100, 200], 180)

    first = client.get(f"/api/jobs/{job['id']}/thumbnails/1")
    assert first.status_code == 200
    assert first.headers["content-type"] == "image/png"
    assert first.content.startswith(b"\x89PNG")
    width, height = Image.open(io.BytesIO(first.content)).size
    assert abs(width - 160) <= 1 and abs(height - 320) <= 1  # 100 x 200 points, longest side 320

    second = Image.open(io.BytesIO(client.get(f"/api/jobs/{job['id']}/thumbnails/2").content))
    assert abs(second.size[0] - 320) <= 1 and abs(second.size[1] - 320) <= 1


def test_a_thumbnail_shows_the_page_as_rotated(client):
    job = rotate(client, [100], 90)  # a tall page turned on its side
    width, height = Image.open(io.BytesIO(client.get(f"/api/jobs/{job['id']}/thumbnails/1").content)).size
    assert width > height


def test_a_page_beyond_the_end_is_404(client):
    job = rotate(client, [100, 100, 100], 90)
    response = client.get(f"/api/jobs/{job['id']}/thumbnails/4")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "invalid_page"


def test_only_pdf_results_have_thumbnails(client):
    source = upload(client, pdf_bytes([100, 100, 100]))
    started = client.post("/api/tools/split-pdf", json={"file_id": source["id"], "mode": "each"})
    job = finish(client, started.json()["id"])  # several parts, so the result is a ZIP

    for path in ("thumbnails", "thumbnails/1"):
        response = client.get(f"/api/jobs/{job['id']}/{path}")
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "not_previewable"


def test_an_unknown_job_has_no_thumbnails(client):
    assert client.get(f"/api/jobs/{'0' * 32}/thumbnails").status_code == 404
    assert client.get(f"/api/jobs/{'0' * 32}/thumbnails/1").status_code == 404