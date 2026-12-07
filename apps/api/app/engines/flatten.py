import io
import logging
from pathlib import Path

import pypdfium2 as pdfium
from pypdf import PdfReader, PdfWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from app.core.errors import AppError
from app.engines.pdf_edit import _engine_errors
from app.engines.render import _PDFIUM_LOCK, render_thumbnail_png

logger = logging.getLogger("docora.flatten")

MAX_SIDE_PX = 5000
JPEG_QUALITY = 90


def _picture_page(document: pdfium.PdfDocument, index: int, dpi: int) -> bytes:
    """One page, annotations and form fields included, as a PDF page that holds only a picture."""
    page = document[index]
    try:
        width, height = page.get_size()  # in points, as displayed (rotation applied)
        scale = min(dpi / 72, MAX_SIDE_PX / max(width, height))
        image = page.render(scale=scale, may_draw_forms=True).to_pil().convert("RGB")
    finally:
        page.close()
    jpeg = io.BytesIO()
    image.save(jpeg, "JPEG", quality=JPEG_QUALITY, optimize=True)
    jpeg.seek(0)
    out = io.BytesIO()
    pdf = canvas.Canvas(out, pagesize=(width, height))
    pdf.drawImage(ImageReader(jpeg), 0, 0, width, height)
    pdf.showPage()
    pdf.save()
    return out.getvalue()


def flatten_pdf(source: Path, output: Path, dpi: int) -> int:
    """Rebuilds every page as a picture. Returns the page count."""
    with _engine_errors("flatten_failed", "The PDF couldn't be flattened. It may be damaged."):
        writer = PdfWriter()
        with _PDFIUM_LOCK:
            document = pdfium.PdfDocument(str(source))
            try:
                document.init_forms()  # must come before pages are opened, so form fields are drawn
                for index in range(len(document)):
                    writer.add_page(PdfReader(io.BytesIO(_picture_page(document, index, dpi))).pages[0])
            finally:
                document.close()
        with open(output, "wb") as handle:
            writer.write(handle)
        return len(writer.pages)


def validate_flatten(path: Path, expected_pages: int) -> None:
    """Checks every page is still there, and that none of them holds text or annotations any more."""
    try:
        reader = PdfReader(str(path))
        if len(reader.pages) != expected_pages:
            raise ValueError(f"expected {expected_pages} pages but found {len(reader.pages)}")
        for number, page in enumerate(reader.pages, start=1):
            if page.extract_text().strip():
                raise ValueError(f"page {number} still holds text")
            if page.get("/Annots"):
                raise ValueError(f"page {number} still holds annotations")
        render_thumbnail_png(path, 1, 120)
    except Exception as exc:
        logger.error("The flattened PDF failed its check: %s", exc)
        raise AppError(
            "export_invalid",
            "The flattened PDF didn't pass its check, so it was not saved. Please try again.",
            422,
        ) from exc