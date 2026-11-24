import logging
from pathlib import Path

import pypdfium2 as pdfium

from app.core.errors import AppError
from app.engines.render import _PDFIUM_LOCK

logger = logging.getLogger("docora.pdf_text")

MAX_CHARS = 50_000


def _tidy(text: str) -> str:
    """Normalise line endings, drop trailing spaces and squeeze runs of blank lines."""
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    cleaned = "\n".join(lines).strip("\n")
    while "\n\n\n" in cleaned:
        cleaned = cleaned.replace("\n\n\n", "\n\n")
    return cleaned


def extract_page_text(path: Path, page_number: int) -> tuple[str, bool]:
    """The text a PDF page holds, as a reader's text selection would see it. Returns (text, was_cut_short)."""
    try:
        with _PDFIUM_LOCK:
            document = pdfium.PdfDocument(str(path))
            try:
                if page_number < 1 or page_number > len(document):
                    raise AppError("invalid_page", "That page doesn't exist in this document.", 404)
                page = document[page_number - 1]
                try:
                    text_page = page.get_textpage()
                    try:
                        raw = text_page.get_text_range()
                    finally:
                        text_page.close()
                finally:
                    page.close()
            finally:
                document.close()
    except AppError:
        raise
    except Exception as exc:
        logger.exception("extract_page_text failed")
        raise AppError("text_failed", "The text of this page couldn't be read.", 422) from exc

    text = _tidy(raw)
    if len(text) > MAX_CHARS:
        return text[:MAX_CHARS], True
    return text, False