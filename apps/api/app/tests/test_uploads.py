import base64

TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)


def upload(client, data: bytes, name: str = "doc.pdf"):
    return client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})


def test_valid_pdf_is_accepted(client, make_pdf):
    response = upload(client, make_pdf(pages=3), "report.pdf")
    assert response.status_code == 201
    body = response.json()
    assert body["kind"] == "pdf"
    assert body["pages"] == 3
    assert body["name"] == "report.pdf"
    assert len(body["id"]) == 32


def test_png_is_accepted(client):
    response = upload(client, TINY_PNG, "pixel.png")
    assert response.status_code == 201
    assert response.json()["kind"] == "png"


def test_extension_is_not_trusted(client):
    response = upload(client, b"just some plain text, definitely not a pdf", "fake.pdf")
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_type"


def test_real_pdf_with_wrong_extension_is_still_a_pdf(client, make_pdf):
    response = upload(client, make_pdf(), "renamed.txt")
    assert response.status_code == 201
    assert response.json()["kind"] == "pdf"


def test_empty_file_is_rejected(client):
    response = upload(client, b"", "empty.pdf")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "file_empty"


def test_oversized_file_is_rejected(client):
    response = upload(client, b"%PDF-" + b"0" * (1024 * 1024 + 10), "big.pdf")
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


def test_damaged_pdf_is_rejected(client):
    response = upload(client, b"%PDF-1.4\nthis is garbage, not a real pdf body", "broken.pdf")
    assert response.status_code == 400


def test_encrypted_pdf_is_rejected(client, make_pdf):
    response = upload(client, make_pdf(password="secret"), "locked.pdf")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "pdf_encrypted"


def test_too_many_pages_is_rejected(client, make_pdf):
    response = upload(client, make_pdf(pages=51), "long.pdf")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "pdf_too_many_pages"


def test_filename_is_sanitised(client, make_pdf):
    response = upload(client, make_pdf(), "../../etc/pass:wd.pdf")
    assert response.status_code == 201
    assert "/" not in response.json()["name"]
    assert ":" not in response.json()["name"]