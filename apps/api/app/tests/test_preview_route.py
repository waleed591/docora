import time

from pypdf import PdfWriter


def pdf_bytes(pages: int) -> bytes:
    import io

    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=200, height=200)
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


def test_a_pdf_result_can_be_previewed_inline(client):
    source = upload(client, pdf_bytes(2))
    started = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": 90})
    job = finish(client, started.json()["id"])

    response = client.get(f"/api/jobs/{job['id']}/preview")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"].startswith("inline")
    assert response.content.startswith(b"%PDF")
    assert response.headers["x-content-type-options"] == "nosniff"


def test_download_is_still_an_attachment(client):
    source = upload(client, pdf_bytes(2))
    started = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": 90})
    job = finish(client, started.json()["id"])

    response = client.get(job["download_url"])
    assert response.status_code == 200
    assert response.headers["content-disposition"].startswith("attachment")


def test_only_pdf_results_can_be_previewed(client):
    source = upload(client, pdf_bytes(3))
    started = client.post("/api/tools/split-pdf", json={"file_id": source["id"], "mode": "each"})
    job = finish(client, started.json()["id"])  # several parts, so the result is a ZIP

    response = client.get(f"/api/jobs/{job['id']}/preview")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "not_previewable"


def test_an_unknown_job_has_no_preview(client):
    assert client.get(f"/api/jobs/{'0' * 32}/preview").status_code == 404