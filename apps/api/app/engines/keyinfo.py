import re

_MONTHS = (
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|"
    r"Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
)

DATE = re.compile(
    rf"""
      \b\d{{4}}-\d{{1,2}}-\d{{1,2}}\b
    | \b\d{{1,2}}[/.\-]\d{{1,2}}[/.\-]\d{{2,4}}\b
    | \b\d{{1,2}}(?:st|nd|rd|th)?\s+(?:of\s+)?{_MONTHS}\.?,?\s+\d{{4}}\b
    | \b{_MONTHS}\.?\s+\d{{1,2}}(?:st|nd|rd|th)?,?\s+\d{{4}}\b
    | \b{_MONTHS}\.?\s+\d{{4}}\b
    """,
    re.VERBOSE | re.IGNORECASE,
)

_NUMBER = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?"
_CODES = r"(?:USD|EUR|GBP|CAD|AUD|JPY|INR|CHF)"
_SCALE = r"(?:\s?(?:million|billion|thousand|bn|[kKmM])\b)?"

AMOUNT = re.compile(
    rf"(?:[$€£¥₹]|\b{_CODES}\b)\s?{_NUMBER}{_SCALE}|(?<![\d,.]){_NUMBER}\s?(?:{_CODES}\b|dollars\b|euros\b|pounds\b)",
    re.IGNORECASE,
)

MAX_CONTEXT = 160


def _scan(pattern: re.Pattern[str], pages: list[tuple[int, str]], limit: int) -> tuple[list[dict], bool]:
    items: list[dict] = []
    seen: set[tuple[int, str]] = set()
    for number, text in pages:
        for match in pattern.finditer(text):
            value = " ".join(match.group(0).split())
            key = (number, value.lower())
            if key in seen:
                continue
            seen.add(key)
            if len(items) >= limit:
                return items, True
            start = text.rfind("\n", 0, match.start()) + 1
            end = text.find("\n", match.end())
            line = " ".join(text[start : end if end != -1 else len(text)].split())
            if len(line) > MAX_CONTEXT:
                line = line[: MAX_CONTEXT - 1] + "…"
            items.append({"text": value, "page": number, "context": line})
    return items, False


def find_key_info(pages: list[tuple[int, str]], limit: int = 200) -> dict:
    """Dates and currency amounts, as written, with their page and line. Pattern matching only: nothing is interpreted."""
    dates, dates_capped = _scan(DATE, pages, limit)
    amounts, amounts_capped = _scan(AMOUNT, pages, limit)
    return {"dates": dates, "amounts": amounts, "capped": dates_capped or amounts_capped}