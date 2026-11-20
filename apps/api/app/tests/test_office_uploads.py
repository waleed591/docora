import io
import zipfile

from docx import Document
from openpyxl import Workbook
from pptx import Presentation


def docx_bytes(*paragraphs: str) -> bytes:
    document = Document()
    for text in paragraphs or ("Hello from Word",):
        document.add_paragraph(text)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def xlsx_bytes() -> bytes:
    workbook = Workbook()
    sheet = workbook.active
    sheet["A1"] = "Quarterly revenue"
    sheet["B1"] = 12345
    sheet.column_dimensions["A"].width = 30
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def pptx_bytes(*titles: str) -> bytes:
    presentation = Presentation()
    for title in titles or ("Opening slide",):
        slide = presentation.slides.add_slide(presentation.slide_layouts[5])
        slide.shapes.title.text = title
    buffer = io.BytesIO()
    presentation.save(buffer)
    return buffer.getvalue()


def with_extra_entry(data: bytes, name: str, content: bytes) -> bytes:
    """Return the same ZIP with one more file inside it."""
    buffer = io.BytesIO(data)
    with zipfile.ZipFile(buffer, "a", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(name, content)
    return buffer.getvalue()


def upload(client, data: bytes, name: str):
    return client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})


def test_docx_is_recognised(client):
    response = upload(client, docx_bytes(), "letter.docx")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["kind"] == "docx"
    assert body["pages"] is None


def test_xlsx_is_recognised(client):
    response = upload(client, xlsx_bytes(), "budget.xlsx")
    assert response.status_code == 201, response.text
    assert response.json()["kind"] == "xlsx"


def test_pptx_is_recognised(client):
    response = upload(client, pptx_bytes(), "talk.pptx")
    assert response.status_code == 201, response.text
    assert response.json()["kind"] == "pptx"


def test_the_extension_is_not_trusted_for_office_files(client):
    response = upload(client, docx_bytes(), "actually-a-word-file.txt")
    assert response.status_code == 201
    assert response.json()["kind"] == "docx"


def test_a_plain_zip_is_rejected(client):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("notes.txt", "just a zip file, not an office document")
    response = upload(client, buffer.getvalue(), "archive.docx")
    assert response.status_code == 415
    assert response.json()["error"]["code"] == "unsupported_type"


def test_a_damaged_zip_is_rejected(client):
    response = upload(client, b"PK\x03\x04" + b"this is garbage, not a real archive", "broken.docx")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "office_damaged"


def test_files_with_macros_are_rejected(client):
    macro_docx = with_extra_entry(docx_bytes(), "word/vbaProject.bin", b"not really a macro")
    response = upload(client, macro_docx, "macro.docx")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "macros_not_supported"


def test_a_file_that_expands_too_much_is_rejected(client, monkeypatch):
    monkeypatch.setattr("app.engines.office.MAX_UNCOMPRESSED_BYTES", 1_000_000)
    bulky = with_extra_entry(docx_bytes(), "word/filler.bin", b"\0" * 2_000_000)
    response = upload(client, bulky, "bulky.docx")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "office_too_large"


def test_a_file_with_too_many_parts_is_rejected(client, monkeypatch):
    monkeypatch.setattr("app.engines.office.MAX_ENTRIES", 3)
    response = upload(client, docx_bytes(), "complex.docx")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "office_too_complex"