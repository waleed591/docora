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


def upload(client, data: bytes, name: str = "doc.pdf", endpoint: str = "/api/uploads") -> dict:
    response = client.post(endpoint, files={"file": (name, data, "application/pdf")})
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


def result_bytes(client, job: dict) -> bytes:
    return client.get(job["download_url"]).content


def result_pdf(client, job: dict) -> PdfReader:
    return PdfReader(io.BytesIO(result_bytes(client, job)))


def widths(reader: PdfReader) -> list[float]:
    return [float(p.mediabox.width) for p in reader.pages]


def text_of(page) -> str:
    return " ".join(page.extract_text().split())


# ---------- rotate ----------


def test_rotate_all_pages(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    job = run(client, "/api/tools/rotate-pdf", {"file_id": source["id"], "angle": 90})
    assert job["result_name"] == "doc-rotated.pdf"
    assert [p.rotation for p in result_pdf(client, job).pages] == [90, 90, 90]


def test_rotate_selected_pages_only(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    job = run(client, "/api/tools/rotate-pdf", {"file_id": source["id"], "angle": 90, "pages": "2"})
    assert [p.rotation for p in result_pdf(client, job).pages] == [0, 90, 0]


def test_rotation_adds_to_existing_rotation(client):
    source = upload(client, varied_pdf([100], rotations=[90]))
    job = run(client, "/api/tools/rotate-pdf", {"file_id": source["id"], "angle": 90})
    assert [p.rotation for p in result_pdf(client, job).pages] == [180]


def test_rotate_rejects_an_odd_angle(client):
    source = upload(client, varied_pdf([100]))
    response = client.post("/api/tools/rotate-pdf", json={"file_id": source["id"], "angle": 45})
    assert response.status_code == 422


# ---------- delete, extract, reorder ----------


def test_delete_pages(client):
    source = upload(client, varied_pdf([100, 200, 300, 400, 500]))
    job = run(client, "/api/tools/delete-pages", {"file_id": source["id"], "pages": "2, 4"})
    assert job["result_name"] == "doc-edited.pdf"
    assert widths(result_pdf(client, job)) == [100, 300, 500]


def test_deleting_every_page_is_refused(client):
    source = upload(client, varied_pdf([100, 200]))
    response = client.post("/api/tools/delete-pages", json={"file_id": source["id"], "pages": "1-2"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "no_pages_left"


def test_extract_pages_keeps_document_order(client):
    source = upload(client, varied_pdf([100, 200, 300, 400, 500]))
    job = run(client, "/api/tools/extract-pages", {"file_id": source["id"], "pages": "4, 2-3"})
    assert job["result_name"] == "doc-extract.pdf"
    assert widths(result_pdf(client, job)) == [200, 300, 400]


def test_reorder_pages(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    job = run(client, "/api/tools/reorder-pages", {"file_id": source["id"], "order": "3, 1, 2"})
    assert job["result_name"] == "doc-reordered.pdf"
    assert widths(result_pdf(client, job)) == [300, 100, 200]


def test_reverse_order_with_a_backwards_range(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    job = run(client, "/api/tools/reorder-pages", {"file_id": source["id"], "order": "3-1"})
    assert widths(result_pdf(client, job)) == [300, 200, 100]


def test_reorder_must_list_every_page_exactly_once(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    for bad in ["1, 2", "1, 1, 2, 3"]:
        response = client.post("/api/tools/reorder-pages", json={"file_id": source["id"], "order": bad})
        assert response.status_code == 400, bad
        assert response.json()["error"]["code"] == "invalid_order", bad


def test_page_selections_outside_the_document_are_rejected(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    for path in ["/api/tools/delete-pages", "/api/tools/extract-pages"]:
        response = client.post(path, json={"file_id": source["id"], "pages": "9"})
        assert response.status_code == 400, path
        assert response.json()["error"]["code"] == "invalid_range", path


# ---------- page numbers ----------


def test_page_numbers_default_format(client):
    source = upload(client, varied_pdf([200, 200, 200]))
    job = run(client, "/api/tools/page-numbers", {"file_id": source["id"]})
    assert job["result_name"] == "doc-numbered.pdf"
    texts = [text_of(p) for p in result_pdf(client, job).pages]
    assert texts == ["Page 1 of 3", "Page 2 of 3", "Page 3 of 3"]


def test_page_numbers_can_skip_the_first_page(client):
    source = upload(client, varied_pdf([200, 200, 200]))
    job = run(client, "/api/tools/page-numbers", {"file_id": source["id"], "skip_first": True})
    texts = [text_of(p) for p in result_pdf(client, job).pages]
    assert texts == ["", "Page 1 of 2", "Page 2 of 2"]


def test_page_numbers_on_a_rotated_page(client):
    source = upload(client, varied_pdf([300], rotations=[90]))  # 300 x 200 rotated: reads as 200 x 300
    job = run(client, "/api/tools/page-numbers", {"file_id": source["id"], "format": "page_n"})
    page = result_pdf(client, job).pages[0]
    assert page.rotation == 0
    assert (float(page.mediabox.width), float(page.mediabox.height)) == (200.0, 300.0)
    assert text_of(page) == "Page 1"


# ---------- watermark ----------


def test_watermark_text_is_added(client):
    source = upload(client, varied_pdf([300, 300]))
    job = run(
        client,
        "/api/tools/watermark-pdf",
        {"file_id": source["id"], "text": "CONFIDENTIAL", "layout": "horizontal"},
    )
    assert job["result_name"] == "doc-watermarked.pdf"
    reader = result_pdf(client, job)
    assert len(reader.pages) == 2
    assert all("CONFIDENTIAL" in text_of(p) for p in reader.pages)


def test_diagonal_watermark_succeeds(client):
    original = varied_pdf([300])
    source = upload(client, original)
    job = run(client, "/api/tools/watermark-pdf", {"file_id": source["id"], "text": "DRAFT"})
    assert len(result_pdf(client, job).pages) == 1
    assert len(result_bytes(client, job)) > len(original)


def test_watermark_rejects_text_the_fonts_cannot_draw(client):
    source = upload(client, varied_pdf([300]))
    response = client.post("/api/tools/watermark-pdf", json={"file_id": source["id"], "text": "\u673a\u5bc6"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "unsupported_characters"


# ---------- protect and unlock ----------


def test_protect_encrypts_the_pdf(client):
    source = upload(client, varied_pdf([100, 200, 300]))
    job = run(client, "/api/tools/protect-pdf", {"file_id": source["id"], "password": "s3cret!"})
    assert job["result_name"] == "doc-protected.pdf"

    reader = result_pdf(client, job)
    assert reader.is_encrypted
    assert int(reader.decrypt("wrong")) == 0
    assert int(reader.decrypt("s3cret!")) != 0
    assert len(reader.pages) == 3


def test_protect_requires_a_real_password(client):
    source = upload(client, varied_pdf([100]))
    response = client.post("/api/tools/protect-pdf", json={"file_id": source["id"], "password": "abc"})
    assert response.status_code == 422


def test_unlock_with_the_right_password(client, make_pdf):
    locked = upload(client, make_pdf(pages=2, password="secret"), "locked.pdf", "/api/uploads/locked")
    assert locked["kind"] == "pdf"
    job = run(client, "/api/tools/unlock-pdf", {"file_id": locked["id"], "password": "secret"})
    assert job["result_name"] == "locked-unlocked.pdf"

    reader = result_pdf(client, job)
    assert not reader.is_encrypted
    assert len(reader.pages) == 2


def test_unlock_with_the_wrong_password_fails_clearly(client, make_pdf):
    locked = upload(client, make_pdf(password="secret"), "locked.pdf", "/api/uploads/locked")
    response = client.post("/api/tools/unlock-pdf", json={"file_id": locked["id"], "password": "nope"})
    assert response.status_code == 202
    job = finish(client, response.json()["id"])
    assert job["status"] == "failed"
    assert job["error_code"] == "wrong_password"


def test_locked_upload_rejects_an_unprotected_pdf(client):
    response = client.post(
        "/api/uploads/locked", files={"file": ("plain.pdf", varied_pdf([100]), "application/pdf")}
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "pdf_not_encrypted"


def test_locked_upload_rejects_a_non_pdf(client):
    response = client.post("/api/uploads/locked", files={"file": ("x.png", TINY_PNG, "image/png")})
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_type"


def test_locked_files_cannot_be_used_by_other_tools(client, make_pdf):
    locked = upload(client, make_pdf(password="secret"), "locked.pdf", "/api/uploads/locked")
    response = client.post("/api/tools/split-pdf", json={"file_id": locked["id"], "mode": "each"})
    assert response.status_code == 404


def test_protect_then_unlock_round_trip(client):
    source = upload(client, varied_pdf([100, 200]))
    protected = run(client, "/api/tools/protect-pdf", {"file_id": source["id"], "password": "round-trip"})

    locked = upload(client, result_bytes(client, protected), "p.pdf", "/api/uploads/locked")
    unlocked = run(client, "/api/tools/unlock-pdf", {"file_id": locked["id"], "password": "round-trip"})

    reader = result_pdf(client, unlocked)
    assert not reader.is_encrypted
    assert widths(reader) == [100, 200]


# ---------- metadata ----------


def test_metadata_round_trip(client):
    source = upload(client, varied_pdf([100]))
    job = run(
        client,
        "/api/tools/pdf-metadata",
        {"file_id": source["id"], "title": "Quarterly report", "author": "A. Writer", "keywords": "finance, q3"},
    )
    assert job["result_name"] == "doc-updated.pdf"

    again = upload(client, result_bytes(client, job), "updated.pdf")
    response = client.get(f"/api/tools/pdf-metadata/{again['id']}")
    assert response.status_code == 200
    assert response.json() == {
        "title": "Quarterly report",
        "author": "A. Writer",
        "subject": "",
        "keywords": "finance, q3",
    }


def test_metadata_fields_can_be_cleared(client):
    source = upload(client, varied_pdf([100]))
    first = run(client, "/api/tools/pdf-metadata", {"file_id": source["id"], "title": "Secret plans"})

    again = upload(client, result_bytes(client, first), "first.pdf")
    second = run(client, "/api/tools/pdf-metadata", {"file_id": again["id"], "title": ""})

    final = upload(client, result_bytes(client, second), "second.pdf")
    assert client.get(f"/api/tools/pdf-metadata/{final['id']}").json()["title"] == ""


# ---------- shared checks ----------


def test_every_pdf_tool_rejects_an_image(client):
    png = upload(client, TINY_PNG, "p.png")
    cases = {
        "/api/tools/rotate-pdf": {"angle": 90},
        "/api/tools/delete-pages": {"pages": "1"},
        "/api/tools/extract-pages": {"pages": "1"},
        "/api/tools/reorder-pages": {"order": "1"},
        "/api/tools/page-numbers": {},
        "/api/tools/watermark-pdf": {"text": "X"},
        "/api/tools/protect-pdf": {"password": "abcd"},
        "/api/tools/pdf-metadata": {},
    }
    for path, extra in cases.items():
        response = client.post(path, json={"file_id": png["id"], **extra})
        assert response.status_code == 400, path
        assert response.json()["error"]["code"] == "wrong_file_type", path


def test_unknown_file_ids_are_404(client):
    response = client.post("/api/tools/rotate-pdf", json={"file_id": "0" * 32, "angle": 90})
    assert response.status_code == 404
    assert client.get(f"/api/tools/pdf-metadata/{'0' * 32}").status_code == 404