from app.engines.compare import compare_units
from app.tests.test_edit_pdf import pdf_of, upload
from app.tests.test_result_text import text_pdf

FIRST = text_pdf(["Solar panels cut costs.", "Dogs bark loudly."], ["Page two stays."])
SECOND = text_pdf(["Solar panels cut costs.", "Cats purr softly."], ["Page two stays.", "A new line."])


def compare(client, a: bytes, b: bytes):
    first, second = upload(client, a, "a.pdf"), upload(client, b, "b.pdf")
    return client.post("/api/tools/compare-pdfs", json={"file_id_a": first["id"], "file_id_b": second["id"]})


def test_differences_come_back_with_their_pages(client):
    response = compare(client, FIRST, SECOND)
    assert response.status_code == 200, response.text
    body = response.json()
    assert [change["kind"] for change in body["changes"]] == ["changed", "added"]
    changed, added = body["changes"]
    assert changed["before"] == {"text": "Dogs bark loudly.", "pages": [1]}
    assert changed["after"] == {"text": "Cats purr softly.", "pages": [1]}
    assert added["before"] is None and added["after"] == {"text": "A new line.", "pages": [2]}
    assert (body["same_sentences"], body["removed_sentences"], body["added_sentences"]) == (2, 1, 2)
    assert 0 < body["similarity"] < 1
    assert body["name_a"] == "a.pdf" and body["truncated"] is False


def test_identical_documents_have_no_differences(client):
    body = compare(client, FIRST, FIRST).json()
    assert body["changes"] == [] and body["similarity"] == 1.0


def test_a_pdf_with_no_text_says_to_run_ocr(client):
    response = compare(client, FIRST, pdf_of([(300, 300, 0)]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_text_found"


def test_unknown_files_are_refused(client):
    first = upload(client, FIRST)
    response = client.post("/api/tools/compare-pdfs", json={"file_id_a": first["id"], "file_id_b": "0" * 32})
    assert response.status_code == 404


def test_removed_blocks_and_page_lists():
    first = [(1, "Keep this."), (1, "Drop this."), (2, "Drop that too."), (3, "Keep the end.")]
    second = [(1, "Keep this."), (1, "Keep the end.")]
    result = compare_units(first, second)
    assert len(result["changes"]) == 1
    change = result["changes"][0]
    assert change["kind"] == "removed" and change["after"] is None
    assert change["before"]["pages"] == [1, 2]