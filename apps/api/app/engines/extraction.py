import re

from app.engines.keyinfo import AMOUNT, DATE

INVOICE_FIELDS = (
    ("invoice_number", "Invoice number"),
    ("invoice_date", "Invoice date"),
    ("due_date", "Due date"),
    ("vendor", "Vendor"),
    ("customer", "Customer"),
    ("currency", "Currency"),
    ("subtotal", "Subtotal"),
    ("tax", "Tax"),
    ("total", "Total"),
    ("payment_terms", "Payment terms"),
)
CONTRACT_FIELDS = (
    ("parties", "Parties"),
    ("effective_date", "Effective date"),
    ("term", "Term"),
    ("renewal", "Renewal"),
    ("termination", "Termination"),
    ("payment_terms", "Payment terms"),
    ("governing_law", "Governing law"),
    ("confidentiality", "Confidentiality"),
    ("liability", "Liability"),
    ("key_obligations", "Key obligations"),
)
FIELDS = {"invoice": INVOICE_FIELDS, "contract": CONTRACT_FIELDS}
ITEM_KEYS = ("description", "quantity", "unit_price", "amount")
MAX_VALUE = 500
MAX_ITEMS = 100

Pages = list[tuple[int, str]]


def _text(value) -> str | None:
    """A short single-line string, or None. Lists are joined, and anything else is ignored."""
    if isinstance(value, list):
        value = "; ".join(str(part) for part in value if isinstance(part, (str, int, float)) and not isinstance(part, bool))
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        return None
    cleaned = " ".join(str(value).split())
    return cleaned[:MAX_VALUE] or None


def _page(value, valid: set[int]) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value in valid else None


def normalize(kind: str, raw, valid_pages: set[int]) -> dict:
    """Turns whatever a provider returned into the fixed shape. Unknown keys and invented pages are dropped."""
    raw = raw if isinstance(raw, dict) else {}
    given = raw.get("fields") if isinstance(raw.get("fields"), dict) else {}
    fields = []
    for key, label in FIELDS[kind]:
        entry = given.get(key)
        if isinstance(entry, dict):
            value, page = _text(entry.get("value")), _page(entry.get("page"), valid_pages)
        else:
            value, page = _text(entry), None
        fields.append({"key": key, "label": label, "value": value, "page": page if value else None})
    items: list[dict] = []
    if kind == "invoice" and isinstance(raw.get("line_items"), list):
        for item in raw["line_items"][:MAX_ITEMS]:
            if isinstance(item, dict):
                row = {key: _text(item.get(key)) for key in ITEM_KEYS}
                if any(row.values()):
                    items.append(row)
    return {"fields": fields, "line_items": items}


# ---- basic pattern-based extraction, used by the built-in provider ----

_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9\-/]*")


def _after(pages: Pages, label: str, value: re.Pattern[str], last: bool = False) -> tuple[str | None, int | None]:
    """The value that follows a label, with its page. By default the first one, or the last one if `last`."""
    hit: tuple[str | None, int | None] = (None, None)
    for number, text in pages:
        for match in re.finditer(label, text, re.IGNORECASE):
            rest = text[match.end() : match.end() + 120].lstrip(" :#\t")
            found = value.match(rest)
            if found:
                hit = (" ".join(found.group(0).split()), number)
                if not last:
                    return hit
    return hit


def _sentences(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+", " ".join(text.split())) if len(part.strip()) >= 3]


def _sentence(pages: Pages, pattern: str) -> tuple[str | None, int | None]:
    for number, text in pages:
        for sentence in _sentences(text):
            if re.search(pattern, sentence, re.IGNORECASE):
                return sentence[:300], number
    return None, None


def _currency(value: str | None) -> str | None:
    if not value:
        return None
    if value[0] in "$€£¥₹":
        return value[0]
    code = re.search(r"\b[A-Za-z]{3}\b", value)
    return code.group(0).upper() if code else None


def _entry(hit: tuple[str | None, int | None]) -> dict:
    return {"value": hit[0], "page": hit[1]}


def heuristic_extract(kind: str, pages: Pages) -> dict:
    """Finds the fields that follow predictable labels or wording. It never finds names of vendors or customers."""
    fields: dict[str, dict] = {}
    if kind == "invoice":
        total = _after(pages, r"(?<!sub)(?<!sub )\b(?:grand\s+)?total(?:\s+due)?", AMOUNT, last=True)
        subtotal = _after(pages, r"sub\s?-?total", AMOUNT)
        fields = {
            "invoice_number": _entry(_after(pages, r"invoice\s*(?:no\.?|number|#)", _ID)),
            "invoice_date": _entry(_after(pages, r"invoice\s*date", DATE)),
            "due_date": _entry(_after(pages, r"due\s*date|date\s*due|\bdue(?=\s*:)", DATE)),
            "subtotal": _entry(subtotal),
            "tax": _entry(_after(pages, r"\b(?:sales\s+tax|vat|gst|tax)\b[^\n$€£]{0,25}", AMOUNT)),
            "total": _entry(total),
            "currency": {"value": _currency(total[0] or subtotal[0]), "page": total[1] or subtotal[1]},
        }
    else:
        parties: tuple[str | None, int | None] = (None, None)
        for number, text in pages:
            match = re.search(r"between\s+(.+?)\s+and\s+(.+?)[,.(;]", " ".join(text.split()), re.IGNORECASE)
            if match:
                parties = (f"{match.group(1)}; {match.group(2)}", number)
                break
        law: tuple[str | None, int | None] = (None, None)
        for number, text in pages:
            match = re.search(r"governed\s+by\s+(?:the\s+)?laws?\s+of\s+([^.;\n]+)", text, re.IGNORECASE)
            if match:
                law = (" ".join(match.group(1).split()), number)
                break
        fields = {
            "parties": _entry(parties),
            "effective_date": _entry(_after(pages, r"effective(?:\s+(?:as\s+of|date))?", DATE)),
            "term": _entry(_sentence(pages, r"\bterm\b")),
            "renewal": _entry(_sentence(pages, r"renew")),
            "termination": _entry(_sentence(pages, r"terminat")),
            "payment_terms": _entry(_sentence(pages, r"payment|payable")),
            "governing_law": _entry(law),
            "confidentiality": _entry(_sentence(pages, r"confidential")),
            "liability": _entry(_sentence(pages, r"liabilit")),
        }
    return {"fields": fields, "line_items": []}