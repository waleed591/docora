import pytest
from pypdf import PdfReader, PdfWriter

from app.tests.test_edit_pdf import finish, pdf_of, render, text, upload
from app.tests.test_edit_redaction import everything_in
from app.tests.test_result_text import text_pdf

PAGE = pdf_of([(300, 300, 0)])
PASSWORD = "correct-horse"
WATERMARK = {"text": "DRAFT", "layout": "horizontal", "size": "large", "color": "red", "opacity": 100}


def send(client, pdf: bytes, objects=None, **extra):
    source = upload(client, pdf)
    return client.post("/api/tools/edit-pdf", json={"file_id": source["id"], "objects": objects or [], **extra})


def protected(client, tmp_path, pdf: bytes, objects=None, **extra):
    """Saves with a password and returns the path of the encrypted download."""
    response = send(client, pdf, objects, **extra)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    path = tmp_path / "protected.pdf"
    path.write_bytes(client.get(job["download_url"]).content)
    return path


def unlocked(path, password: str, tmp_path):
    """A plain copy of an encrypted file, for inspecting what is inside it."""
    reader = PdfReader(str(path))
    assert int(reader.decrypt(password)) != 0
    writer = PdfWriter(clone_from=reader)
    plain = tmp_path / "plain.pdf"
    with open(plain, "wb") as handle:
        writer.write(handle)
    return plain


def test_the_result_needs_the_password(client, tmp_path):
    path = protected(client, tmp_path, PAGE, [text(text="HELLO", x=20, y=20, size=20)], password=PASSWORD)
    reader = PdfReader(str(path))
    assert reader.is_encrypted
    assert int(reader.decrypt("wrong-password")) == 0
    assert int(reader.decrypt(PASSWORD)) != 0
    assert len(reader.pages) == 1
    assert "HELLO" in reader.pages[0].extract_text()


def test_a_password_alone_is_enough_to_save(client, tmp_path):
    path = protected(client, tmp_path, pdf_of([(300, 300, 0), (300, 300, 0)]), password=PASSWORD)
    reader = PdfReader(str(path))
    assert reader.is_encrypted
    assert int(reader.decrypt(PASSWORD)) != 0
    assert len(reader.pages) == 2


def test_without_a_password_the_result_is_not_encrypted(client, tmp_path):
    path = protected(client, tmp_path, PAGE, [text(text="HELLO", x=20, y=20, size=20)])
    assert not PdfReader(str(path)).is_encrypted


def test_bad_passwords_are_rejected(client):
    for bad in ["abc", "", "x" * 129, 12345, ["a"]]:
        assert send(client, PAGE, [text()], password=bad).status_code == 422, bad


def test_blank_and_control_character_passwords_are_refused(client):
    for bad in ["      ", "abc\x07def"]:
        response = send(client, PAGE, [text()], password=bad)
        assert response.status_code == 400, bad
        assert response.json()["error"]["code"] == "invalid_password"


def test_redacted_text_stays_gone_in_a_protected_file(client, tmp_path):
    pdf = text_pdf(["CLASSIFIEDNINE", "Second line"], ["Public notes"])
    redaction = {"type": "redact", "page": 1, "rects": [[30, 38, 230, 57]]}
    path = protected(client, tmp_path, pdf, [redaction], password=PASSWORD)
    plain = unlocked(path, PASSWORD, tmp_path)
    assert b"CLASSIFIEDNINE" not in everything_in(plain)
    
    page1_text = PdfReader(str(plain)).pages[0].extract_text()
    assert "CLASSIFIEDNINE" not in page1_text
    assert "Second line" in page1_text


def test_stamps_edits_and_a_password_work_together(client, tmp_path):
    path = protected(
        client,
        tmp_path,
        PAGE,
        [text(text="HELLO", x=20, y=20, size=20)],
        watermark=WATERMARK,
        page_numbers={},
        password=PASSWORD,
    )
    plain = unlocked(path, PASSWORD, tmp_path)
    page_text = PdfReader(str(plain)).pages[0].extract_text()
    assert "HELLO" in page_text
    assert "DRAFT" in page_text
    assert render(plain) is not None


def test_the_password_is_never_sent_back(client):
    response = send(client, PAGE, [text()], password=PASSWORD)
    assert response.status_code == 202
    assert PASSWORD not in response.text
    job = finish(client, response.json()["id"])
    assert PASSWORD not in str(job)