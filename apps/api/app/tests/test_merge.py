import io
import time

from pypdf import PdfReader


def upload_pdf(client, data: bytes, name: str = "doc.pdf") -> str:
    response = client.post("/api/uploads", files={"file": (name, data, "application/pdf")})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def wait_for_job(client, job_id: str, timeout: float = 10.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        body = client.get(f"/api/jobs/{job_id}").json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def test_merge_combines_pages_in_order(client, make_pdf):
    first = upload_pdf(client, make_pdf(pages=2, width=200), "a.pdf")
    second = upload_pdf(client, make_pdf(pages=3, width=300), "b.pdf")

    response = client.post("/api/tools/merge-pdf", json={"file_ids": [first, second]})
    assert response.status_code == 202
    job = wait_for_job(client, response.json()["id"])

    assert job["status"] == "succeeded"
    assert job["result_name"] == "merged.pdf"

    download = client.get(job["download_url"])
    assert download.status_code == 200
    assert download.headers["content-type"] == "application/pdf"

    merged = PdfReader(io.BytesIO(download.content))
    widths = [float(page.mediabox.width) for page in merged.pages]
    assert widths == [200, 200, 300, 300, 300]


def test_merge_needs_at_least_two_files(client, make_pdf):
    only = upload_pdf(client, make_pdf())
    response = client.post("/api/tools/merge-pdf", json={"file_ids": [only]})
    assert response.status_code == 422


def test_merge_unknown_file_is_404(client, make_pdf):
    real = upload_pdf(client, make_pdf())
    response = client.post("/api/tools/merge-pdf", json={"file_ids": [real, "0" * 32]})
    assert response.status_code == 404


def test_merge_malformed_id_cannot_traverse_paths(client, make_pdf):
    real = upload_pdf(client, make_pdf())
    response = client.post("/api/tools/merge-pdf", json={"file_ids": [real, "../../secret"]})
    assert response.status_code == 404


def test_merge_rejects_non_pdf(client, make_pdf):
    import base64

    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
    )
    pdf_id = upload_pdf(client, make_pdf())
    png_id = client.post("/api/uploads", files={"file": ("p.png", png, "image/png")}).json()["id"]
    response = client.post("/api/tools/merge-pdf", json={"file_ids": [pdf_id, png_id]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_merge_rejects_too_many_total_pages(client, make_pdf):
    a = upload_pdf(client, make_pdf(pages=40))
    b = upload_pdf(client, make_pdf(pages=40))
    response = client.post("/api/tools/merge-pdf", json={"file_ids": [a, b]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_pages"


def test_unknown_job_is_404(client):
    assert client.get("/api/jobs/not-a-real-job").status_code == 404
    assert client.get("/api/jobs/not-a-real-job/download").status_code == 404