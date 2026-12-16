from app.tests.test_convert_word import table_pdf
from app.tests.test_edit_pdf import pdf_of, upload
from app.tests.test_result_text import text_pdf


def extract(client, pdf: bytes, **extra):
    source = upload(client, pdf)
    return client.post("/api/tools/extract-tables", json={"file_id": source["id"], **extra})


def test_a_ruled_table_comes_back_as_rows(client):
    response = extract(client, table_pdf())
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["tables"]) == 1
    table = body["tables"][0]
    assert (table["page"], table["index"], table["rows"], table["columns"]) == (1, 1, 3, 3)
    assert table["cells"][0] == ["Item", "Qty", "Price"]
    assert table["cells"][1][2] == "1,250.50"
    assert body["capped"] is False and body["truncated"] is False


def test_plain_text_has_no_tables(client):
    response = extract(client, text_pdf(["Just a sentence of plain text."]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_tables_found"


def test_page_choices_are_checked(client):
    assert extract(client, table_pdf(), first_page=2).status_code == 400
    assert extract(client, table_pdf(), first_page=1, last_page=1).status_code == 200
    assert extract(client, table_pdf(), first_page=0).status_code == 422


def test_only_a_limited_number_of_pages_is_read(client, monkeypatch):
    monkeypatch.setattr("app.api.table_tools.MAX_PAGES", 1)
    two_pages = pdf_of([(400, 500, 0), (400, 500, 0)])
    response = extract(client, two_pages)
    assert response.status_code == 422  # no tables, but the range was accepted
    assert extract(client, table_pdf()).json()["truncated"] is False


def test_the_cell_limit_stops_and_says_so(client, monkeypatch):
    monkeypatch.setattr("app.engines.tables.MAX_CELLS", 4)
    response = extract(client, table_pdf())
    assert response.status_code == 422  # the only table was too big to include


def test_unknown_files_are_refused(client):
    assert client.post("/api/tools/extract-tables", json={"file_id": "0" * 32}).status_code == 404