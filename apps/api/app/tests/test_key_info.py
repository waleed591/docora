from app.engines.keyinfo import find_key_info
from app.tests.test_edit_pdf import pdf_of, upload
from app.tests.test_result_text import text_pdf

INVOICE = text_pdf(
    ["Invoice date: 5 March 2026", "Due: 2026-04-05", "Total: $1,250.50", "Paid 300 EUR"],
    ["Meeting on 12/05/2026"],
)


def extract(client, pdf: bytes):
    source = upload(client, pdf)
    return client.post("/api/tools/extract-key-info", json={"file_id": source["id"]})


def test_dates_and_amounts_come_back_with_their_pages(client):
    response = extract(client, INVOICE)
    assert response.status_code == 200, response.text
    body = response.json()
    assert [(item["text"], item["page"]) for item in body["dates"]] == [
        ("5 March 2026", 1),
        ("2026-04-05", 1),
        ("12/05/2026", 2),
    ]
    assert [(item["text"], item["page"]) for item in body["amounts"]] == [("$1,250.50", 1), ("300 EUR", 1)]
    assert body["pages_scanned"] == 2 and body["truncated"] is False and body["capped"] is False


def test_each_item_carries_the_line_it_was_found_on(client):
    body = extract(client, INVOICE).json()
    assert body["amounts"][0]["context"] == "Total: $1,250.50"
    assert body["dates"][0]["context"] == "Invoice date: 5 March 2026"


def test_a_pdf_with_no_text_says_to_run_ocr(client):
    response = extract(client, pdf_of([(300, 300, 0)]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_text_found"


def test_other_files_and_unknown_ids_are_refused(client):
    assert client.post("/api/tools/extract-key-info", json={"file_id": "0" * 32}).status_code == 404


def test_only_the_first_pages_are_read_past_the_limit(client, monkeypatch):
    monkeypatch.setattr("app.api.extract_tools.MAX_EXTRACT_PAGES", 1)
    body = extract(client, INVOICE).json()
    assert body["truncated"] is True and body["pages_scanned"] == 1
    assert all(item["page"] == 1 for item in body["dates"] + body["amounts"])


def test_date_formats():
    text = "Jan 5, 2026; 5th of January 2026; March 2026; 2026-1-5; 05.01.26; version 1.2 and 7 apples"
    found = [item["text"] for item in find_key_info([(1, text)])["dates"]]
    assert found == ["Jan 5, 2026", "5th of January 2026", "March 2026", "2026-1-5", "05.01.26"]


def test_amount_formats():
    text = "$5 million, USD 40, 1,000 dollars, £3.50, 12 and 2026 alone, 300 eur"
    found = [item["text"] for item in find_key_info([(1, text)])["amounts"]]
    assert found == ["$5 million", "USD 40", "1,000 dollars", "£3.50", "300 eur"]


def test_the_same_value_twice_on_a_page_is_listed_once():
    result = find_key_info([(1, "Pay $10 now.\nPay $10 later."), (2, "Pay $10 again.")])
    assert [(item["text"], item["page"]) for item in result["amounts"]] == [("$10", 1), ("$10", 2)]