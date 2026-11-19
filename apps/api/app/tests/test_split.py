import io
import time
import zipfile

from pypdf import PdfReader, PdfWriter


def varied_pdf(widths: list[int]) -> bytes:
    """A real PDF whose page widths identify each page."""
    writer = PdfWriter()
    for width in widths:
        writer.add_blank_page(width=width, height=200)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload_pdf(client, data: bytes) -> str:
    response = client.post("/api/uploads", files={"file": ("doc.pdf", data, "application/pdf")})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def finish(client, job_id: str) -> dict:
    deadline = time.time() + 10
    while time.time() < deadline:
        body = client.get(f"/api/jobs/{job_id}").json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def widths_of(data: bytes) -> list[float]:
    return [float(p.mediabox.width) for p in PdfReader(io.BytesIO(data)).pages]


def test_multiple_ranges_produce_a_zip(client):
    file_id = upload_pdf(client, varied_pdf([100, 200, 300, 400, 500]))
    response = client.post(
        "/api/tools/split-pdf", json={"file_id": file_id, "mode": "ranges", "ranges": "1-2, 4"}
    )
    assert response.status_code == 202
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded"
    assert job["result_name"] == "split.zip"

    download = client.get(job["download_url"])
    assert download.headers["content-type"] == "application/zip"
    archive = zipfile.ZipFile(io.BytesIO(download.content))
    names = sorted(archive.namelist())
    assert len(names) == 2
    assert widths_of(archive.read(names[0])) == [100, 200]
    assert widths_of(archive.read(names[1])) == [400]


def test_single_range_produces_a_pdf(client):
    file_id = upload_pdf(client, varied_pdf([100, 200, 300, 400, 500]))
    response = client.post(
        "/api/tools/split-pdf", json={"file_id": file_id, "mode": "ranges", "ranges": "2-3"}
    )
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded"
    assert job["result_name"] == "pages.pdf"
    download = client.get(job["download_url"])
    assert download.headers["content-type"] == "application/pdf"
    assert widths_of(download.content) == [200, 300]


def test_every_page_mode_makes_one_file_per_page(client):
    file_id = upload_pdf(client, varied_pdf([100, 200, 300]))
    response = client.post("/api/tools/split-pdf", json={"file_id": file_id, "mode": "each"})
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded"
    archive = zipfile.ZipFile(io.BytesIO(client.get(job["download_url"]).content))
    names = sorted(archive.namelist())
    assert len(names) == 3
    assert [widths_of(archive.read(n)) for n in names] == [[100], [200], [300]]


def test_invalid_ranges_are_rejected(client):
    file_id = upload_pdf(client, varied_pdf([100, 200, 300]))
    for bad in ["9", "3-1", "abc", "0", "1-", "-2", "1-2-3", "   "]:
        response = client.post(
            "/api/tools/split-pdf", json={"file_id": file_id, "mode": "ranges", "ranges": bad}
        )
        assert response.status_code == 400, bad
        assert response.json()["error"]["code"] == "invalid_range", bad


def test_ranges_mode_requires_ranges(client):
    file_id = upload_pdf(client, varied_pdf([100, 200]))
    response = client.post("/api/tools/split-pdf", json={"file_id": file_id, "mode": "ranges"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_range"


def test_split_rejects_non_pdf(client):
    import base64

    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
    )
    png_id = client.post("/api/uploads", files={"file": ("p.png", png, "image/png")}).json()["id"]
    response = client.post("/api/tools/split-pdf", json={"file_id": png_id, "mode": "each"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_split_unknown_file_is_404(client):
    response = client.post("/api/tools/split-pdf", json={"file_id": "0" * 32, "mode": "each"})
    assert response.status_code == 404