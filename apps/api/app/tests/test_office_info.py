import io

from docx import Document
from openpyxl import Workbook
from pptx import Presentation


def docx_bytes() -> bytes:
    document = Document()
    document.add_paragraph("Hello")
    document.core_properties.title = "Quarterly report"
    document.core_properties.author = "A. Writer"
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def xlsx_bytes(hidden: bool) -> bytes:
    workbook = Workbook()
    workbook.active.title = "Summary"
    workbook.create_sheet("R&D")
    if hidden:
        workbook.create_sheet("Scratch").sheet_state = "hidden"
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def pptx_bytes(slides: int) -> bytes:
    presentation = Presentation()
    for _ in range(slides):
        presentation.slides.add_slide(presentation.slide_layouts[5])
    buffer = io.BytesIO()
    presentation.save(buffer)
    return buffer.getvalue()


def facts_for(client, data: bytes, name: str) -> dict[str, str]:
    uploaded = client.post("/api/uploads", files={"file": (name, data, "application/octet-stream")})
    assert uploaded.status_code == 201, uploaded.text
    response = client.get(f"/api/tools/office-info/{uploaded.json()['id']}")
    assert response.status_code == 200, response.text
    return {fact["label"]: fact["value"] for fact in response.json()["facts"]}


def test_a_word_document_reports_its_properties(client):
    facts = facts_for(client, docx_bytes(), "report.docx")
    assert facts["Title"] == "Quarterly report"
    assert facts["Author"] == "A. Writer"
    assert facts["Embedded images"] == "0"


def test_a_workbook_lists_its_sheets_and_the_hidden_ones(client):
    facts = facts_for(client, xlsx_bytes(hidden=True), "budget.xlsx")
    assert facts["Sheets"] == "3"
    assert facts["Sheet names"] == "Summary, R&D, Scratch"
    assert facts["Hidden sheets"] == "Scratch"


def test_a_workbook_without_hidden_sheets_says_nothing_about_them(client):
    facts = facts_for(client, xlsx_bytes(hidden=False), "budget.xlsx")
    assert facts["Sheets"] == "2"
    assert "Hidden sheets" not in facts


def test_a_presentation_counts_its_slides(client):
    facts = facts_for(client, pptx_bytes(3), "talk.pptx")
    assert facts["Slides"] == "3"


def test_a_pdf_has_no_office_details(client, make_pdf):
    uploaded = client.post("/api/uploads", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
    response = client.get(f"/api/tools/office-info/{uploaded.json()['id']}")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "wrong_file_type"


def test_an_unknown_file_is_404(client):
    assert client.get(f"/api/tools/office-info/{'0' * 32}").status_code == 404