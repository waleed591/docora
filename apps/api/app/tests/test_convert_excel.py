from openpyxl import load_workbook

from app.engines.pdf_convert import parse_number
from app.tests.test_convert_word import converted, start_convert, table_pdf
from app.tests.test_edit_pdf import finish
from app.tests.test_result_text import text_pdf


def sheet(client, tmp_path, **extra):
    path = converted(client, tmp_path, "pdf-to-excel", table_pdf(), ".xlsx", **extra)
    workbook = load_workbook(str(path))
    assert workbook.sheetnames == ["P1-T1"]
    return workbook["P1-T1"]


def test_tables_become_sheets_with_numbers(client, tmp_path):
    ws = sheet(client, tmp_path)
    assert [ws["A1"].value, ws["B1"].value, ws["C1"].value] == ["Item", "Qty", "Price"]
    assert ws["B2"].value == 2 and ws["C2"].value == 1250.5
    assert ws["B3"].value == "007"  # a leading zero stays text


def test_a_cell_that_looks_like_a_formula_stays_text(client, tmp_path):
    cell = sheet(client, tmp_path)["C3"]
    assert cell.value == "=1+1" and cell.data_type == "s"


def test_numbers_can_be_left_as_text(client, tmp_path):
    ws = sheet(client, tmp_path, convert_numbers=False)
    assert ws["B2"].value == "2" and ws["C2"].value == "1,250.50"


def test_a_pdf_without_tables_fails_clearly(client):
    response = start_convert(client, "pdf-to-excel", text_pdf(["Just a sentence of plain text."]))
    job = finish(client, response.json()["id"])
    assert job["status"] == "failed" and job["error_code"] == "no_tables_found"


def test_which_text_counts_as_a_number():
    assert parse_number("1,250.50") == 1250.5 and parse_number("-3") == -3 and parse_number("0.5") == 0.5
    for text in ("007", "$5", "1,25", "12345678901234567", "1 000", "abc", ""):
        assert parse_number(text) is None, text