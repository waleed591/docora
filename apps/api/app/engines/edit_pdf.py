import io
import logging
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader, PdfWriter, Transformation
from reportlab.pdfgen import canvas

from app.core.errors import AppError
from app.engines.pdf_edit import _engine_errors, ensure_latin_text
from app.engines.render import render_thumbnail_png

logger = logging.getLogger("docora.edit_pdf")

# These two numbers are shared with the editor in the browser, so the page you see matches the file you save.
LINE_HEIGHT = 1.2  # line spacing, as a multiple of the font size
BASELINE_RATIO = 0.947  # distance from the top of a line to its baseline, as a multiple of the font size
MAX_VALIDATED_PAGES = 25


@dataclass(frozen=True)
class TextObject:
    """Text placed on a page. x and y are points from the top-left of the page as a reader sees it."""

    page: int
    x: float
    y: float
    text: str
    size: float
    color: tuple[float, float, float]
    bold: bool = False


def normalize_text(text: str) -> str:
    """Line endings become \\n and tabs become four spaces."""
    return text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ")


def check_text(text: str) -> None:
    """Text must use characters the built-in PDF fonts can draw. A new line is the only control character allowed."""
    ensure_latin_text(text)
    if any((ord(ch) < 32 and ch != "\n") or ord(ch) == 127 for ch in text):
        raise AppError(
            "unsupported_characters",
            "The text contains characters that can't be saved. Remove any unusual symbols and try again.",
            400,
        )


def hex_to_rgb(value: str) -> tuple[float, float, float]:
    """#rrggbb as three numbers from 0 to 1."""
    return (int(value[1:3], 16) / 255, int(value[3:5], 16) / 255, int(value[5:7], 16) / 255)


def _draw_text(pdf: canvas.Canvas, obj: TextObject, page_height: float) -> None:
    pdf.setFont("Helvetica-Bold" if obj.bold else "Helvetica", obj.size)
    pdf.setFillColorRGB(*obj.color)
    for index, line in enumerate(obj.text.split("\n")):
        if not line:
            continue  # a blank line draws nothing but still takes up its height
        baseline_from_top = obj.y + BASELINE_RATIO * obj.size + index * LINE_HEIGHT * obj.size
        pdf.drawString(obj.x, page_height - baseline_from_top, line)


def apply_edits(input_path: Path, output_path: Path, objects: list[TextObject]) -> list[int]:
    """Draw the objects on their pages. Returns the numbers of the pages that were changed.

    Only edited pages are touched. Each is turned upright first, so the overlay is drawn in the orientation the
    reader sees, as the watermark and page-number tools do.
    """
    by_page: dict[int, list[TextObject]] = defaultdict(list)
    for obj in objects:
        by_page[obj.page].append(obj)
    edited = sorted(by_page)

    with _engine_errors("edit_failed", "Your changes couldn't be applied. The PDF may be damaged."):
        writer = PdfWriter(clone_from=str(input_path))

        boxes: dict[int, tuple[float, float, float, float]] = {}
        for number in edited:
            page = writer.pages[number - 1]
            page.transfer_rotation_to_content()
            box = page.cropbox
            boxes[number] = (float(box.left), float(box.bottom), float(box.width), float(box.height))

        buffer = io.BytesIO()
        first = boxes[edited[0]]
        pdf = canvas.Canvas(buffer, pagesize=(first[2], first[3]))
        for number in edited:
            _left, _bottom, width, height = boxes[number]
            pdf.setPageSize((width, height))
            for obj in by_page[number]:
                _draw_text(pdf, obj, height)
            pdf.showPage()
        pdf.save()
        buffer.seek(0)
        overlay = PdfReader(buffer)

        for number, layer in zip(edited, overlay.pages):
            left, bottom, _width, _height = boxes[number]
            writer.pages[number - 1].merge_transformed_page(layer, Transformation().translate(left, bottom))

        with open(output_path, "wb") as handle:
            writer.write(handle)
    return edited


def validate_output(path: Path, expected_pages: int, edited_pages: list[int]) -> None:
    """Check the saved file before it is offered: it opens, it has every page, and the edited pages draw."""
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            raise ValueError("the result is encrypted")
        if len(reader.pages) != expected_pages:
            raise ValueError(f"expected {expected_pages} pages but found {len(reader.pages)}")
        for number in edited_pages[:MAX_VALIDATED_PAGES]:
            render_thumbnail_png(path, number, 120)
    except Exception as exc:
        logger.error("The edited PDF failed its integrity check: %s", exc)
        raise AppError(
            "export_invalid",
            "The edited PDF didn't pass its integrity check, so it was not saved. Please try again.",
            422,
        ) from exc