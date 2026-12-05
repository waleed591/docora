import io
import logging
from pathlib import Path
from typing import Mapping, Sequence

import pypdfium2 as pdfium
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, NameObject
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from app.core.errors import AppError
from app.engines.pdf_edit import _engine_errors
from app.engines.render import _PDFIUM_LOCK

logger = logging.getLogger("docora.redact")

REDACT_DPI = 200  # pages are drawn at this resolution before they are rebuilt as pictures
MAX_SIDE_PX = 5000  # and never larger than this on the longest side
JPEG_QUALITY = 90
EDGE_PAD = 1.0  # points added around every box, so the soft edges of letters can't peek out

Rect4 = tuple[float, float, float, float]  # x0, y0, x1, y1 in points from the top-left of the page as displayed


def _redacted_page(document: pdfium.PdfDocument, index: int, rects: Sequence[Rect4]) -> bytes:
    """One page as a PDF that holds only a picture, with the boxes painted solid black."""
    page = document[index]
    try:
        width, height = page.get_size()  # in points, as the page is displayed (its rotation is applied)
        scale = min(REDACT_DPI / 72, MAX_SIDE_PX / max(width, height))
        image: Image.Image = page.render(scale=scale).to_pil().convert("RGB")
    finally:
        page.close()

    sx = image.width / width
    sy = image.height / height
    draw = ImageDraw.Draw(image)
    for x0, y0, x1, y1 in rects:
        left = max(0.0, min(x0, x1) - EDGE_PAD)
        top = max(0.0, min(y0, y1) - EDGE_PAD)
        right = min(float(width), max(x0, x1) + EDGE_PAD)
        bottom = min(float(height), max(y0, y1) + EDGE_PAD)
        if right <= left or bottom <= top:
            continue
        draw.rectangle(
            [int(left * sx), int(top * sy), int(right * sx) + 1, int(bottom * sy) + 1],
            fill=(0, 0, 0),
        )

    jpeg = io.BytesIO()
    image.save(jpeg, "JPEG", quality=JPEG_QUALITY, optimize=True)
    jpeg.seek(0)

    out = io.BytesIO()
    pdf = canvas.Canvas(out, pagesize=(width, height))
    pdf.drawImage(ImageReader(jpeg), 0, 0, width, height)
    pdf.showPage()
    pdf.save()
    return out.getvalue()


def _without_internal_links(page) -> None:
    """Removes links that jump to another page of the document, from a page being copied.

    Such a link points at a page object. Copying it would bring that page, text and all, into the new file,
    which for a redacted page would undo the redaction.
    """
    annots = page.get("/Annots")
    if annots is None:
        return
    kept = ArrayObject()
    for reference in annots.get_object():
        annot = reference.get_object()
        if str(annot.get("/Subtype")) == "/Link":
            action = annot.get("/A")
            action = action.get_object() if action is not None else None
            if "/Dest" in annot or (action is not None and str(action.get("/S")) == "/GoTo"):
                continue
        kept.append(reference)
    if len(kept) > 0:
        page[NameObject("/Annots")] = kept
    else:
        del page["/Annots"]


def redact_pdf(source: Path, output: Path, redactions: Mapping[int, Sequence[Rect4]]) -> None:
    """Writes a copy of the PDF in which the listed pages are rebuilt as pictures with the boxes blacked out.

    Other pages are copied as they are. Bookmarks, document properties and links between pages are not carried over.
    """
    with _engine_errors("redact_failed", "The pages couldn't be redacted. The PDF may be damaged."):
        reader = PdfReader(str(source))
        replacements: dict[int, bytes] = {}
        with _PDFIUM_LOCK:
            document = pdfium.PdfDocument(str(source))
            try:
                for number in sorted(redactions):
                    replacements[number] = _redacted_page(document, number - 1, redactions[number])
            finally:
                document.close()

        writer = PdfWriter()
        for number, page in enumerate(reader.pages, start=1):
            if number in replacements:
                writer.add_page(PdfReader(io.BytesIO(replacements[number])).pages[0])
            else:
                _without_internal_links(page)
                writer.add_page(page)
        with open(output, "wb") as handle:
            writer.write(handle)


def redact_in_place(path: Path, redactions: Mapping[int, Sequence[Rect4]]) -> None:
    """Redacts a file and replaces it with the result."""
    staged = path.with_name(path.name + ".redacted")
    try:
        redact_pdf(path, staged, redactions)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def validate_redactions(path: Path, pages: Sequence[int]) -> None:
    """Checks that each redacted page holds no extractable text and no annotations. Fails the save if one does."""
    try:
        reader = PdfReader(str(path))
        for number in pages:
            page = reader.pages[number - 1]
            if page.extract_text().strip():
                raise ValueError(f"page {number} still holds text")
            if page.get("/Annots"):
                raise ValueError(f"page {number} still holds annotations")
    except Exception as exc:
        logger.error("The redacted PDF failed its safety check: %s", exc)
        raise AppError(
            "export_invalid",
            "The redacted PDF didn't pass its safety check, so it was not saved. Please try again.",
            422,
        ) from exc