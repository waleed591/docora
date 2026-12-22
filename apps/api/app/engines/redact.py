import logging
import warnings
from pathlib import Path
from typing import Mapping, Sequence

import fitz  # PyMuPDF

from app.core.errors import AppError
from app.engines.pdf_edit import _engine_errors

logger = logging.getLogger("docora.redact")

# x0, y0, x1, y1 — points from the top-left of the *visible* page (rotation applied).
# Same coordinate system pypdfium2's get_size() returns, so callers don't change.
Rect4 = tuple[float, float, float, float]

# Colour painted over a redacted area after its content is removed.
REDACT_FILL = (0.0, 0.0, 0.0)


def _collect_removed_text(page: fitz.Page, rects: Sequence[Rect4]) -> set[str]:
    """Collect text spans that fall inside the redact rects, for verification."""
    removed: set[str] = set()
    redact_rects = [fitz.Rect(*r) for r in rects if r[2] > r[0] and r[3] > r[1]]
    if not redact_rects:
        return removed
    try:
        blocks = page.get_text("dict").get("blocks", [])
        for block in blocks:
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                for span in line.get("spans", []):
                    span_rect = fitz.Rect(span["bbox"])
                    if any(span_rect.intersects(r) for r in redact_rects):
                        text = span.get("text", "").strip()
                        if text and len(text) > 1:
                            removed.add(text)
    except Exception as exc:
        logger.warning("Could not collect text for verification: %s", exc)
    return removed


def _apply_redactions(page: fitz.Page, rects: Sequence[Rect4]) -> None:
    """Remove content inside each rect and paint the rect black.

    Handles:
      - annotations intersecting a rect (PyMuPDF's apply_redactions doesn't
        touch annotation objects by default — delete them manually first)
      - text, images, and vector graphics intersecting a rect
    """
    redact_rects = [fitz.Rect(*r) for r in rects if r[2] > r[0] and r[3] > r[1]]
    if not redact_rects:
        return

    # Delete annotations that intersect any redaction rect.
    # Highlights have no /Rect property — PyMuPDF derives it from /QuadPoints
    # and emits a harmless UserWarning; suppress it.
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            annots = list(page.annots() or [])
        for annot in annots:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    annot_rect = annot.rect
            except Exception:
                continue
            if any(annot_rect.intersects(r) for r in redact_rects):
                try:
                    page.delete_annot(annot)
                except Exception:
                    pass
    except Exception as exc:
        logger.warning("Could not remove annotations: %s", exc)

    for r in redact_rects:
        page.add_redact_annot(r, fill=REDACT_FILL, cross_out=False)
    page.apply_redactions()


def _remove_links_to_redacted_pages(doc: fitz.Document, redacted_indices: set[int]) -> None:
    """Remove link annotations that jump to a redacted page (0-based index)."""
    for page_num in range(len(doc)):
        page = doc[page_num]
        try:
            links = page.get_links()
        except Exception:
            continue
        for link in links:
            target = link.get("page")
            if target is not None and target in redacted_indices:
                try:
                    page.delete_link(link)
                except Exception:
                    pass


def _clear_outline(doc: fitz.Document) -> None:
    """Remove the bookmark tree so no redacted titles remain in /Outlines."""
    try:
        doc.set_toc([])
    except Exception as exc:
        logger.warning("Could not clear TOC via set_toc: %s", exc)
    # Belt-and-braces: some documents keep an empty outline object referenced
    # from the catalog. Drop the catalog reference directly.
    try:
        if doc.get_toc():
            catalog = doc.pdf_catalog()
            if catalog:
                doc.xref_set_key(catalog, "Outlines", "null")
    except Exception as exc:
        logger.warning("Could not verify TOC removal: %s", exc)


def _verify_redaction(
    path: Path,
    redactions: Mapping[int, Sequence[Rect4]],
    removed_by_page: dict[int, set[str]],
) -> None:
    """Reopen the saved file and confirm redaction took effect."""
    doc = fitz.open(str(path))
    try:
        for page_number in redactions:
            if page_number < 1 or page_number > len(doc):
                continue
            page = doc[page_number - 1]
            for annot in page.annots() or []:
                if annot.type[0] == fitz.PDF_ANNOT_REDACT:
                    raise ValueError(
                        f"Page {page_number} still has an unapplied redaction annotation"
                    )
            page_text = page.get_text()
            for text in removed_by_page.get(page_number, set()):
                if text in page_text:
                    raise ValueError(
                        f"Page {page_number} still contains redacted text: {text!r}"
                    )
    finally:
        doc.close()


def redact_pdf(source: Path, output: Path, redactions: Mapping[int, Sequence[Rect4]]) -> None:
    """True redaction: content inside the marked rectangles is removed; everything
    else stays as live, searchable text. Each area is painted black afterwards.

    Also:
      - drops annotations that intersect a redaction rect
      - drops bookmarks (they can contain redacted text)
      - drops link annotations that jump to a redacted page
      - clears Info + XMP metadata
      - saves with a full write (not incremental) so pre-redaction content is not
        recoverable by truncating the file
    """
    with _engine_errors("redact_failed", "The pages couldn't be redacted. The PDF may be damaged."):
        doc = fitz.open(str(source))
        try:
            redacted_indices = {n - 1 for n in redactions if 1 <= n <= len(doc)}
            removed_by_page: dict[int, set[str]] = {}

            for page_number, rects in redactions.items():
                if not rects:
                    continue
                if page_number < 1 or page_number > len(doc):
                    logger.warning("Skipping redaction for invalid page %d", page_number)
                    continue
                page = doc[page_number - 1]
                removed_by_page[page_number] = _collect_removed_text(page, rects)
                _apply_redactions(page, rects)

            _clear_outline(doc)
            _remove_links_to_redacted_pages(doc, redacted_indices)

            # Clear metadata (Info + XMP).
            try:
                doc.set_metadata({})
                doc.del_xml_metadata()
            except Exception as exc:
                logger.warning("Could not clear document metadata: %s", exc)

            # Full save — not incremental.
            doc.save(
                str(output),
                garbage=4,
                deflate=True,
                incremental=False,
            )
        finally:
            doc.close()

        _verify_redaction(output, redactions, removed_by_page)


def redact_in_place(path: Path, redactions: Mapping[int, Sequence[Rect4]]) -> None:
    """Redacts a file and replaces it with the result."""
    staged = path.with_name(path.name + ".redacted")
    try:
        redact_pdf(path, staged, redactions)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def validate_redactions(
    path: Path,
    expected_removed: Mapping[int, set[str]] | Sequence[int] | None = None,
) -> None:
    """Verify the redaction output is safe.

    Accepts either:
      - Mapping[int, set[str]]: page number -> text that was supposed to be
        removed from that page (checks text is truly gone)
      - Sequence[int]: page numbers that were redacted (backward-compatible
        with the route's old call; checks only that no unapplied redaction
        annotations remain — the text-level check already ran inside redact_pdf)
      - None: only the annotation check runs

    Raises AppError on failure, with the underlying reason included in the
    message so callers can diagnose the problem.
    """
    if expected_removed is None:
        expected_map: dict[int, set[str]] = {}
    elif isinstance(expected_removed, Mapping):
        expected_map = {int(k): set(v) for k, v in expected_removed.items()}
    else:
        # Sequence[int] — old call style from the route
        expected_map = {int(n): set() for n in expected_removed}

    try:
        doc = fitz.open(str(path))
        try:
            for page_number, expected_texts in expected_map.items():
                if page_number < 1 or page_number > len(doc):
                    continue
                page = doc[page_number - 1]
                for annot in page.annots() or []:
                    if annot.type[0] == fitz.PDF_ANNOT_REDACT:
                        raise ValueError(
                            f"Page {page_number} still has an unapplied redaction annotation"
                        )
                if expected_texts:
                    page_text = page.get_text()
                    for text in expected_texts:
                        if text in page_text:
                            raise ValueError(
                                f"Page {page_number} still contains redacted text: {text!r}"
                            )
        finally:
            doc.close()
    except Exception as exc:
        logger.error("The redacted PDF failed its safety check: %s", exc)
        raise AppError(
            "export_invalid",
            f"The redacted PDF didn't pass its safety check ({exc}), so it was not saved. Please try again.",
            422,
        ) from exc