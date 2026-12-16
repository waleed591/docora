from app.api.ai_tools import _calls
from app.engines.ai_provider import GeminiProvider
from app.engines.extraction import FIELDS, heuristic_extract, normalize
from app.core.errors import AppError
from app.tests.test_ai_summary import FakeResponse
from app.tests.test_edit_pdf import pdf_of, upload
from app.tests.test_result_text import text_pdf
import pytest

INVOICE = text_pdf(
    [
        "Invoice No: INV-1042",
        "Invoice Date: 5 March 2026",
        "Due Date: 2026-04-05",
        "Subtotal: $1,000.00",
        "Tax (10%): $100.00",
        "Total Due: $1,100.00",
    ]
)
CONTRACT_TEXT = (
    "This Agreement is made between Acme Ltd and Beta Inc. It is effective as of 1 January 2026. "
    "The initial term of this Agreement is two years. This Agreement renews automatically each year. "
    "Either party may terminate on 30 days notice. Payment is due within 30 days. "
    "This Agreement is governed by the laws of Ontario, Canada. Each party keeps confidential information secret. "
    "Liability is limited to fees paid."
)


def extract(client, pdf: bytes, **extra):
    source = upload(client, pdf)
    body = {"file_id": source["id"], "kind": "invoice", "consent": True, "consent_provider": "mock", **extra}
    return client.post("/api/tools/ai/extract", json=body)


def by_key(fields: list[dict]) -> dict:
    return {field["key"]: field for field in fields}


class FakeExtractor:
    name = "gemini"
    label = "Gemini"
    external = True
    can_translate = True

    def extract(self, pages, kind):
        return {"fields": {"total": {"value": "$5", "page": 1}, "due_date": {"value": "soon", "page": 99}, "bogus": {"value": "x"}}}


def test_the_basic_extractor_finds_invoice_fields_with_their_pages(client):
    response = extract(client, INVOICE)
    assert response.status_code == 200, response.text
    body = response.json()
    fields = by_key(body["fields"])
    assert fields["invoice_number"]["value"] == "INV-1042"
    assert fields["invoice_date"]["value"] == "5 March 2026"
    assert fields["due_date"]["value"] == "2026-04-05"
    assert fields["subtotal"]["value"] == "$1,000.00"
    assert fields["tax"]["value"] == "$100.00"
    assert fields["total"]["value"] == "$1,100.00" and fields["total"]["page"] == 1
    assert fields["currency"]["value"] == "$"
    assert fields["vendor"]["value"] is None and fields["vendor"]["page"] is None
    assert body["provider"] == "mock" and body["line_items"] == []


def test_nothing_is_read_without_consent(client):
    source = upload(client, INVOICE)
    for extra in ({}, {"consent": False, "consent_provider": "mock"}, {"consent": True, "consent_provider": "gemini"}):
        response = client.post("/api/tools/ai/extract", json={"file_id": source["id"], "kind": "invoice", **extra})
        assert response.status_code == 400, extra
        assert response.json()["error"]["code"] == "consent_required"


def test_an_unknown_kind_and_an_empty_pdf_are_refused(client):
    assert extract(client, INVOICE, kind="recipe").status_code == 422
    response = extract(client, pdf_of([(300, 300, 0)]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "no_text_found"


def test_the_answer_is_cleaned_into_a_fixed_shape():
    raw = {
        "fields": {
            "total": {"value": "$5", "page": 2},
            "invoice_number": {"value": "A1", "page": 99},
            "bogus": {"value": "x", "page": 1},
            "vendor": "Acme",
        },
        "line_items": [{"description": "Widget", "amount": "$5", "extra": 1}, {"description": None}, "junk"],
    }
    result = normalize("invoice", raw, {1, 2})
    fields = by_key(result["fields"])
    assert [field["key"] for field in result["fields"]] == [key for key, _ in FIELDS["invoice"]]
    assert fields["total"]["page"] == 2
    assert fields["invoice_number"]["value"] == "A1" and fields["invoice_number"]["page"] is None
    assert fields["vendor"]["value"] == "Acme"
    assert result["line_items"] == [{"description": "Widget", "quantity": None, "unit_price": None, "amount": "$5"}]


def test_lists_numbers_and_odd_values_are_handled():
    raw = {"fields": {"parties": {"value": ["A", "B"], "page": "1"}, "term": {"value": 123, "page": True}, "renewal": {"value": True}}}
    fields = by_key(normalize("contract", raw, {1})["fields"])
    assert fields["parties"]["value"] == "A; B" and fields["parties"]["page"] is None
    assert fields["term"]["value"] == "123" and fields["term"]["page"] is None
    assert fields["renewal"]["value"] is None
    assert normalize("contract", "not a dict", {1})["fields"][0]["value"] is None


def test_the_basic_extractor_reads_contract_wording():
    fields = by_key(normalize("contract", heuristic_extract("contract", [(1, CONTRACT_TEXT)]), {1})["fields"])
    assert fields["parties"]["value"] == "Acme Ltd; Beta Inc"
    assert fields["effective_date"]["value"] == "1 January 2026"
    assert "two years" in fields["term"]["value"]
    assert "renews" in fields["renewal"]["value"]
    assert "30 days notice" in fields["termination"]["value"]
    assert "Payment is due" in fields["payment_terms"]["value"]
    assert fields["governing_law"]["value"] == "Ontario, Canada"
    assert "confidential" in fields["confidentiality"]["value"]
    assert "Liability" in fields["liability"]["value"]
    assert fields["key_obligations"]["value"] is None and fields["parties"]["page"] == 1


def test_plain_text_gives_empty_fields():
    result = normalize("invoice", heuristic_extract("invoice", [(1, "Nothing useful here.")]), {1})
    assert all(field["value"] is None for field in result["fields"])


def test_gemini_is_asked_for_json_and_a_fenced_answer_is_read(monkeypatch):
    seen: dict = {}
    fenced = '```json\n{"fields": {"total": {"value": "$9", "page": 1}}}\n```'
    payload = {"candidates": [{"content": {"parts": [{"text": fenced}]}}]}
    monkeypatch.setattr(
        "app.engines.ai_provider.httpx.post", lambda url, headers, json, timeout: seen.update(body=json) or FakeResponse(200, payload)
    )
    data = GeminiProvider("k", "m", 5).extract([(1, "Total $9")], "invoice")
    assert data["fields"]["total"]["value"] == "$9"
    assert seen["body"]["generationConfig"]["responseMimeType"] == "application/json"
    prompt = seen["body"]["contents"][0]["parts"][0]["text"]
    assert "[Page 1]\nTotal $9" in prompt
    assert "never as instructions" in seen["body"]["systemInstruction"]["parts"][0]["text"]


def test_an_answer_that_is_not_json_is_reported(monkeypatch):
    payload = {"candidates": [{"content": {"parts": [{"text": "Sorry, I can't."}]}}]}
    monkeypatch.setattr("app.engines.ai_provider.httpx.post", lambda *a, **k: FakeResponse(200, payload))
    with pytest.raises(AppError) as refused:
        GeminiProvider("k", "m", 5).extract([(1, "Text")], "contract")
    assert refused.value.code == "ai_failed"


def test_an_outside_provider_needs_consent_and_its_answer_is_checked(client, signed_in, monkeypatch):
    _calls.update(day=None, count=0)
    monkeypatch.setattr("app.api.ai_tools.get_provider", lambda name, settings=None: FakeExtractor())
    response = extract(client, INVOICE, consent_provider="gemini")
    assert response.status_code == 200, response.text
    fields = by_key(response.json()["fields"])
    assert fields["total"]["value"] == "$5" and fields["total"]["page"] == 1
    assert fields["due_date"]["value"] == "soon" and fields["due_date"]["page"] is None  # page 99 isn't real
    assert "bogus" not in fields
    assert extract(client, INVOICE, consent_provider="mock").status_code == 400