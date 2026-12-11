import difflib
from pathlib import Path

from app.engines.ai_provider import split_sentences
from app.engines.pdf_text import extract_page_text

MAX_PAGES = 100
MAX_UNITS = 4000
MAX_CHANGES = 300
MAX_SNIPPET = 600

Unit = tuple[int, str]


def read_sentences(path: Path, total: int) -> tuple[list[Unit], bool]:
    """Every sentence of a PDF with its page. Returns (sentences, whether the document was cut short)."""
    units: list[Unit] = []
    truncated = total > MAX_PAGES
    for number in range(1, min(total, MAX_PAGES) + 1):
        text, _ = extract_page_text(path, number)
        units.extend((number, sentence) for sentence in split_sentences(text))
        if len(units) >= MAX_UNITS:
            units = units[:MAX_UNITS]
            truncated = True
            break
    return units, truncated


def _side(units: list[Unit]) -> dict | None:
    if not units:
        return None
    text = " ".join(sentence for _, sentence in units)
    if len(text) > MAX_SNIPPET:
        text = text[: MAX_SNIPPET - 1] + "…"
    return {"text": text, "pages": sorted({page for page, _ in units})}


def compare_units(first: list[Unit], second: list[Unit]) -> dict:
    """Differences between two lists of sentences, as blocks that were removed, added or changed."""
    normal_a = [" ".join(sentence.split()) for _, sentence in first]
    normal_b = [" ".join(sentence.split()) for _, sentence in second]
    matcher = difflib.SequenceMatcher(None, normal_a, normal_b, autojunk=False)
    changes: list[dict] = []
    same = removed = added = 0
    capped = False
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            same += i2 - i1
            continue
        removed += i2 - i1
        added += j2 - j1
        if len(changes) >= MAX_CHANGES:
            capped = True
            continue
        kind = "changed" if i2 > i1 and j2 > j1 else "removed" if i2 > i1 else "added"
        changes.append({"kind": kind, "before": _side(first[i1:i2]), "after": _side(second[j1:j2])})
    return {
        "changes": changes,
        "same_sentences": same,
        "removed_sentences": removed,
        "added_sentences": added,
        "similarity": round(matcher.ratio(), 3),
        "capped": capped,
    }