from app.core.ratelimit import classify
from app.tests.test_edit_pdf import finish, pdf_of, upload


def run(client, route: str, body: dict) -> dict:
    response = client.post(f"/api/tools/{route}", json=body)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    return job


def test_a_pdf_result_can_be_fetched_for_reuse(client):
    source = upload(client, pdf_of([(100, 100, 0)]))
    job = run(client, "rotate-pdf", {"file_id": source["id"], "angle": 90})
    reuse = client.get(f"/api/jobs/{job['id']}/file")
    assert reuse.status_code == 200
    assert reuse.headers["content-type"].startswith("application/octet-stream")
    assert reuse.content.startswith(b"%PDF")
    assert reuse.content == client.get(job["download_url"]).content


def test_a_zip_result_cannot_be_reused(client):
    source = upload(client, pdf_of([(100, 100, 0)] * 2))
    job = run(client, "split-pdf", {"file_id": source["id"], "mode": "ranges", "ranges": "1, 2"})
    refused = client.get(f"/api/jobs/{job['id']}/file")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "not_reusable"


def test_an_unknown_job_has_no_file(client):
    assert client.get("/api/jobs/" + "0" * 32 + "/file").status_code == 404


def test_the_file_route_counts_as_a_download():
    assert classify("GET", "/api/jobs/abc/file") == "download"