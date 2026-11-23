import io
import time

from pypdf import PdfReader, PdfWriter


def pdf_of(sizes: list[tuple[int, int]]) -> bytes:
    writer = PdfWriter()
    for width, height in sizes:
        writer.add_blank_page(width=width, height=height)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def upload(client, data: bytes, name: str = "doc.pdf") -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, "application/pdf")})
    assert response.status_code == 201, response.text
    return response.json()


def assemble(client, items: list[dict]) -> PdfReader:
    started = client.post("/api/tools/assemble-pdf", json={"items": items})
    assert started.status_code == 202, started.text
    job_id = started.json()["id"]
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            return PdfReader(io.BytesIO(client.get(job["download_url"]).content))
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def sizes(reader: PdfReader) -> list[tuple[float, float]]:
    return [(float(p.mediabox.width), float(p.mediabox.height)) for p in reader.pages]


def test_a_blank_a4_page_goes_where_it_is_put(client):
    a = upload(client, pdf_of([(100, 100), (150, 150)]))
    reader = assemble(
        client,
        [{"file_id": a["id"], "page": 1}, {"blank": "a4"}, {"file_id": a["id"], "page": 2}],
    )
    assert sizes(reader) == [(100, 100), (595, 842), (150, 150)]


def test_a_blank_letter_page(client):
    a = upload(client, pdf_of([(100, 100)]))
    reader = assemble(client, [{"file_id": a["id"], "page": 1}, {"blank": "letter"}])
    assert sizes(reader)[1] == (612, 792)


def test_a_matching_blank_takes_the_size_of_the_page_before_it(client):
    a = upload(client, pdf_of([(300, 200), (100, 100)]))
    reader = assemble(client, [{"file_id": a["id"], "page": 1}, {"blank": "match"}, {"file_id": a["id"], "page": 2}])
    assert sizes(reader)[1] == (300, 200)


def test_a_matching_blank_uses_the_page_as_it_is_seen(client):
    a = upload(client, pdf_of([(200, 300)]))
    reader = assemble(
        client,
        [{"file_id": a["id"], "page": 1, "rotation": 90}, {"blank": "match"}],
    )
    assert sizes(reader)[1] == (300, 200)  # the first page is turned on its side, so the blank is wide


def test_a_matching_blank_at_the_start_takes_the_next_pages_size(client):
    a = upload(client, pdf_of([(250, 400)]))
    reader = assemble(client, [{"blank": "match"}, {"file_id": a["id"], "page": 1}])
    assert sizes(reader)[0] == (250, 400)


def test_a_blank_page_cannot_also_name_a_page(client):
    a = upload(client, pdf_of([(100, 100)]))
    response = client.post("/api/tools/assemble-pdf", json={"items": [{"blank": "a4", "file_id": a["id"]}]})
    assert response.status_code == 422


def test_a_real_page_needs_both_a_file_and_a_page(client):
    a = upload(client, pdf_of([(100, 100)]))
    for item in ({"file_id": a["id"]}, {"page": 1}, {"rotation": 90}):
        response = client.post("/api/tools/assemble-pdf", json={"items": [item]})
        assert response.status_code == 422, item


def test_blank_pages_alone_are_refused(client):
    response = client.post("/api/tools/assemble-pdf", json={"items": [{"blank": "a4"}, {"blank": "letter"}]})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "no_source_pages"