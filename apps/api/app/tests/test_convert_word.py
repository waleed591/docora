import io

from docx import Document
from reportlab.lib import colors
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle

from app.engines.pdf_layout import Block, Line, group_blocks, join_lines, mark_headings
from app.tests.test_edit_pdf import finish, pdf_of, upload
from app.tests.test_result_text import text_pdf


def report_pdf() -> bytes:
    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(400, 500))
    pdf.setFont("Helvetica-Bold", 24)
    pdf.drawString(40, 440, "Annual Report")
    pdf.setFont("Helvetica", 11)
    for y, line in [
        (380, "This is the first line of the first"),
        (366, "paragraph and it continues here."),
        (330, "Second paragraph starts after a gap"),
        (316, "and also runs on to a second line."),
    ]:
        pdf.drawString(40, y, line)
    pdf.save()
    return buffer.getvalue()


def table_pdf() -> bytes:
    buffer = io.BytesIO()
    table = Table([["Item", "Qty", "Price"], ["Widget", "2", "1,250.50"], ["Gadget", "007", "=1+1"]])
    table.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.black)]))
    SimpleDocTemplate(buffer, pagesize=(400, 500)).build([table])
    return buffer.getvalue()


def start_convert(client, route: str, data: bytes, name: str = "doc.pdf", mime: str = "application/pdf", **extra):
    source = upload(client, data, name, mime)
    return client.post(f"/api/tools/{route}", json={"file_id": source["id"], **extra})


def converted(client, tmp_path, route: str, data: bytes, suffix: str, **extra):
    response = start_convert(client, route, data, **extra)
    assert response.status_code == 202, response.text
    job = finish(client, response.json()["id"])
    assert job["status"] == "succeeded", job
    path = tmp_path / f"result{suffix}"
    path.write_bytes(client.get(job["download_url"]).content)
    return path


def test_headings_and_paragraphs_are_rebuilt(client, tmp_path):
    path = converted(client, tmp_path, "pdf-to-word", report_pdf(), ".docx")
    paragraphs = [p for p in Document(str(path)).paragraphs if p.text.strip()]
    assert paragraphs[0].text == "Annual Report" and paragraphs[0].style.name == "Heading 1"
    assert paragraphs[1].text == "This is the first line of the first paragraph and it continues here."
    assert paragraphs[2].text == "Second paragraph starts after a gap and also runs on to a second line."
    assert len(paragraphs) == 3


def test_a_ruled_table_becomes_a_word_table(client, tmp_path):
    document = Document(str(converted(client, tmp_path, "pdf-to-word", table_pdf(), ".docx")))
    assert len(document.tables) == 1
    table = document.tables[0]
    assert [cell.text for cell in table.rows[0].cells] == ["Item", "Qty", "Price"]
    assert table.cell(1, 2).text == "1,250.50"
    assert "Widget" not in "\n".join(p.text for p in document.paragraphs)


def test_a_pdf_with_no_text_is_refused(client):
    response = start_convert(client, "pdf-to-word", pdf_of([(300, 300, 0)]))
    job = finish(client, response.json()["id"])
    assert job["status"] == "failed" and job["error_code"] == "no_text_found"


def test_pages_without_text_are_flagged(client, tmp_path):
    path = converted(client, tmp_path, "pdf-to-word", text_pdf(["Hello world again"], []), ".docx")
    text = "\n".join(p.text for p in Document(str(path)).paragraphs)
    assert "Hello world again" in text
    assert "Page 2 has no text that could be extracted" in text


def test_too_many_pages_are_refused(client, monkeypatch):
    monkeypatch.setattr("app.api.convert_tools.MAX_CONVERT_PAGES", 1)
    response = start_convert(client, "pdf-to-word", pdf_of([(100, 100, 0)] * 2))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "too_many_pages_for_convert"


def test_images_and_unknown_files_are_refused(client):
    buffer = io.BytesIO()
    from PIL import Image

    Image.new("RGB", (20, 20), "white").save(buffer, "PNG")
    refused = start_convert(client, "pdf-to-word", buffer.getvalue(), "p.png", "image/png")
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "wrong_file_type"
    assert client.post("/api/tools/pdf-to-word", json={"file_id": "0" * 32}).status_code == 404


def line(text: str, top: float, size: float = 11, x0: float = 40) -> Line:
    return Line(text, x0, top, x0 + 100, top + size, size, False, False)


def test_a_word_split_across_lines_is_mended():
    assert join_lines(["inter-", "national trade", "and more"]) == "international trade and more"
    assert join_lines(["well-", "Known"]) == "well- Known"


def test_blocks_split_on_a_big_gap_or_a_size_change():
    blocks = group_blocks([line("a", 0), line("b", 13), line("c", 60), line("Big", 90, size=24)])
    assert [block.text for block in blocks] == ["a b", "c", "Big"]


def test_headings_are_found_by_size():
    def block(size: float, text: str) -> Block:
        return Block(text, 40, 0, 200, 10, size, False, False, 1)

    blocks = [block(11, "x" * 100), block(24, "Title"), block(17, "Part"), block(14, "Small")]
    mark_headings(blocks, 11)
    assert [item.heading for item in blocks] == [0, 1, 2, 3]