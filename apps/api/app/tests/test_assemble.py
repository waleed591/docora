import base64
import io
import time

from pypdf import PdfReader, PdfWriter

TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)


def varied_pdf(widths: list[int], rotations: list[int] | None = None) -> bytes:
    """A real PDF whose page widths identify each page."""
    writer = PdfWriter()
    for index, width in enumerate(widths):
        page = writer.add_blank_page(width=width, height=200)
        if rotations and rotations[index]:
            page.rotate(rotations[index])
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(client, data: bytes, name: str, mime: str = "application/pdf") -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def run(client, items: list[dict]) -> dict:
    response = client.post("/api/tools/assemble-pdf", json={"items": items})
    assert response.status_code == 202, response.text
    job_id = response.json()["id"]
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def result_reader(client, job: dict) -> PdfReader:
    return PdfReader(io.BytesIO(client.get(job["download_url"]).content))


def test_pages_from_several_files_in_a_new_order(client):
    a = upload(client, varied_pdf([100, 200, 300]), "a.pdf")
    b = upload(client, varied_pdf([400, 500]), "b.pdf")
    job = run(
        client,
        [
            {"file_id": b["id"], "page": 2},
            {"file_id": a["id"], "page": 1},
            {"file_id": a["id"], "page": 3},
            {"file_id": b["id"], "page": 1},
        ],
    )
    assert job["result_name"] == "merged.pdf"
    reader = result_reader(client, job)
    assert [float(p.mediabox.width) for p in reader.pages] == [500, 100, 300, 400]


def test_a_page_can_be_used_twice(client):
    a = upload(client, varied_pdf([100, 200, 300]), "a.pdf")
    job = run(
        client,
        [{"file_id": a["id"], "page": 1}, {"file_id": a["id"], "page": 1}, {"file_id": a["id"], "page": 2}],
    )
    assert job["result_name"] == "a-organized.pdf"
    reader = result_reader(client, job)
    assert [float(p.mediabox.width) for p in reader.pages] == [100, 100, 200]


def test_rotation_adds_to_the_pages_own_rotation(client):
    a = upload(client, varied_pdf([100, 200], rotations=[90, 0]), "a.pdf")
    job = run(
        client,
        [{"file_id": a["id"], "page": 1, "rotation": 90}, {"file_id": a["id"], "page": 2, "rotation": 0}],
    )
    assert [p.rotation for p in result_reader(client, job).pages] == [180, 0]


def test_copies_of_one_page_rotate_independently(client):
    a = upload(client, varied_pdf([100]), "a.pdf")
    job = run(
        client,
        [{"file_id": a["id"], "page": 1, "rotation": 0}, {"file_id": a["id"], "page": 1, "rotation": 90}],
    )
    assert [p.rotation for p in result_reader(client, job).pages] == [0, 90]


def test_a_page_that_does_not_exist_is_refused(client):
    a = upload(client, varied_pdf([100, 200, 300]), "a.pdf")
    response = client.post("/api/tools/assemble-pdf", json={"items": [{"file_id": a["id"], "page": 4}]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_page"


def test_bad_requests_are_rejected_by_validation(client):
    a = upload(client, varied_pdf([100]), "a.pdf")
    bad_bodies = [
        {"items": []},
        {"items": [{"file_id": a["id"], "page": 0}]},
        {"items": [{"file_id": a["id"], "page": 1, "rotation": 45}]},
    ]
    for body in bad_bodies:
        assert client.post("/api/tools/assemble-pdf", json=body).status_code == 422, body


def test_too_many_pages_is_refused(client):
    a = upload(client, varied_pdf([100]), "a.pdf")
    items = [{"file_id": a["id"], "page": 1}] * 61  # the test limit is 60
    response = client.post("/api/tools/assemble-pdf", json={"items": items})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_pages"


def test_too_many_files_is_refused(client):
    ids = [upload(client, varied_pdf([100]), f"f{n}.pdf")["id"] for n in range(21)]
    response = client.post(
        "/api/tools/assemble-pdf", json={"items": [{"file_id": file_id, "page": 1} for file_id in ids]}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_files"


def test_an_image_is_rejected(client):
    png = upload(client, TINY_PNG, "p.png", "image/png")
    response = client.post("/api/tools/assemble-pdf", json={"items": [{"file_id": png["id"], "page": 1}]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_an_unknown_file_is_404(client):
    response = client.post("/api/tools/assemble-pdf", json={"items": [{"file_id": "0" * 32, "page": 1}]})
    assert response.status_code == 404