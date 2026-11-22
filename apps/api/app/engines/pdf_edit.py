import io
import logging
import math
from collections import Counter
from contextlib import contextmanager
from pathlib import Path
from typing import Callable, Iterator

from pypdf import PdfReader, PdfWriter, Transformation
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from app.core.errors import AppError

logger = logging.getLogger("docora.pdf_edit")

MAX_PAGE_LIST = 5000
METADATA_FIELDS = {
    "title": "/Title",
    "author": "/Author",
    "subject": "/Subject",
    "keywords": "/Keywords",
}


@contextmanager
def _engine_errors(code: str, message: str) -> Iterator[None]:
    """Turn unexpected failures into a safe message and log the real cause."""
    try:
        yield
    except AppError:
        raise
    except Exception as exc:
        logger.exception("%s failed", code)
        raise AppError(code, message, 422) from exc


def _save(writer: PdfWriter, output_path: Path) -> None:
    with open(output_path, "wb") as handle:
        writer.write(handle)


def _format_pages(numbers: list[int]) -> str:
    shown = ", ".join(str(n) for n in numbers[:8])
    return shown + (", \u2026" if len(numbers) > 8 else "")


# ---------- page selection ----------


def parse_page_order(spec: str, total_pages: int) -> list[int]:
    """Parse text like '3, 1-2, 5-4' into an ordered list of 1-based pages.

    Ranges may run backwards, so '5-1' means 5, 4, 3, 2, 1.
    """
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if not parts:
        raise AppError("invalid_range", "Enter at least one page or range, for example 1-3, 5.", 400)

    pages: list[int] = []
    for part in parts:
        pieces = [x.strip() for x in part.split("-")]
        try:
            if len(pieces) == 1:
                start = end = int(pieces[0])
            elif len(pieces) == 2:
                start, end = int(pieces[0]), int(pieces[1])
            else:
                raise ValueError
        except ValueError:
            raise AppError("invalid_range", f"\u201c{part}\u201d isn't a valid page or range.", 400) from None

        if not (1 <= start <= total_pages and 1 <= end <= total_pages):
            raise AppError(
                "invalid_range",
                f"\u201c{part}\u201d is outside this document, which has {total_pages} pages.",
                400,
            )
        step = 1 if end >= start else -1
        pages.extend(range(start, end + step, step))
        if len(pages) > MAX_PAGE_LIST:
            raise AppError("invalid_range", "That page selection is too long.", 400)
    return pages


def check_full_order(order: list[int], total_pages: int) -> None:
    """A new page order must use every page exactly once."""
    counts = Counter(order)
    missing = [n for n in range(1, total_pages + 1) if n not in counts]
    repeated = sorted(n for n, c in counts.items() if c > 1)
    if missing or repeated:
        problems = []
        if missing:
            problems.append(f"missing {_format_pages(missing)}")
        if repeated:
            problems.append(f"repeated {_format_pages(repeated)}")
        raise AppError(
            "invalid_order",
            f"The new order must list every page exactly once ({'; '.join(problems)}).",
            400,
        )


def select_pages(input_path: Path, output_path: Path, pages: list[int]) -> None:
    """Write a new PDF made of the given 1-based pages, in the given order."""
    with _engine_errors("pages_failed", "These pages couldn't be processed. The PDF may be damaged."):
        reader = PdfReader(str(input_path))
        writer = PdfWriter()
        for number in pages:
            writer.add_page(reader.pages[number - 1])
        _save(writer, output_path)


def rotate_pdf(input_path: Path, output_path: Path, angle: int, pages: list[int] | None) -> None:
    """Rotate the given pages (or all pages) clockwise. Rotation adds to any existing rotation."""
    with _engine_errors("rotate_failed", "This PDF couldn't be rotated. It may be damaged."):
        writer = PdfWriter(clone_from=str(input_path))
        targets = sorted(set(pages)) if pages else range(1, len(writer.pages) + 1)
        for number in targets:
            writer.pages[number - 1].rotate(angle)
        _save(writer, output_path)


# ---------- overlays: page numbers and watermarks ----------

Draw = Callable[[canvas.Canvas, int, int, float, float], None]


def _apply_overlay(input_path: Path, output_path: Path, draw: Draw) -> None:
    """Draw something on every page.

    Rotation is baked into each page first, so the overlay always sits upright
    as the reader sees the page. One overlay PDF is built with a page per source page.
    """
    writer = PdfWriter(clone_from=str(input_path))
    total = len(writer.pages)

    boxes: list[tuple[float, float, float, float]] = []
    for page in writer.pages:
        page.transfer_rotation_to_content()
        box = page.cropbox
        boxes.append((float(box.left), float(box.bottom), float(box.width), float(box.height)))

    buffer = io.BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=(boxes[0][2], boxes[0][3]))
    for index, (_left, _bottom, width, height) in enumerate(boxes):
        pdf.setPageSize((width, height))
        draw(pdf, index, total, width, height)
        pdf.showPage()
    pdf.save()
    buffer.seek(0)
    overlay = PdfReader(buffer)

    for page, (left, bottom, _w, _h), layer in zip(writer.pages, boxes, overlay.pages):
        page.merge_transformed_page(layer, Transformation().translate(left, bottom))
    _save(writer, output_path)


def add_page_numbers(
    input_path: Path, output_path: Path, position: str, fmt: str, start: int, skip_first: bool, preview_index: int = 0, preview_total: int | None = None
) -> None:
    vertical, horizontal = position.split("-")
    size = 10
    margin = 28

    def draw(pdf: canvas.Canvas, index: int, total: int, width: float, height: float) -> None:
        index += preview_index  # the page's true position when drawing a one-page preview
        total = preview_total if preview_total is not None else total
        if skip_first and index == 0:
            return
        number = start + (index - 1 if skip_first else index)
        count = total - 1 if skip_first else total
        last = start + count - 1
        text = {
            "number": f"{number}",
            "page_n": f"Page {number}",
            "page_n_of_total": f"Page {number} of {last}",
            "n_of_total": f"{number} / {last}",
        }[fmt]

        y = margin if vertical == "bottom" else height - margin - size
        pdf.setFont("Helvetica", size)
        pdf.setFillColorRGB(0.25, 0.25, 0.25)
        if horizontal == "left":
            pdf.drawString(margin, y, text)
        elif horizontal == "right":
            pdf.drawRightString(width - margin, y, text)
        else:
            pdf.drawCentredString(width / 2, y, text)

    with _engine_errors("page_numbers_failed", "Page numbers couldn't be added. The PDF may be damaged."):
        _apply_overlay(input_path, output_path, draw)


WATERMARK_COLORS = {"grey": (0.45, 0.45, 0.45), "red": (0.8, 0.1, 0.1), "blue": (0.1, 0.3, 0.8)}
WATERMARK_SIZE = {"small": 0.35, "medium": 0.55, "large": 0.8}


def ensure_latin_text(text: str) -> None:
    """Built-in PDF fonts only cover Western European characters."""
    try:
        text.encode("cp1252")
    except UnicodeEncodeError:
        raise AppError(
            "unsupported_characters",
            "For now, watermark text can only use Latin letters, numbers and common symbols.",
            400,
        ) from None


def add_watermark(
    input_path: Path,
    output_path: Path,
    text: str,
    layout: str,
    size: str,
    color: str,
    opacity: int,
) -> None:
    font = "Helvetica-Bold"
    unit = stringWidth(text, font, 1) or 1.0

    def draw(pdf: canvas.Canvas, _index: int, _total: int, width: float, height: float) -> None:
        span = min(width, height) * math.sqrt(2) if layout == "diagonal" else width
        font_size = max(10.0, min(220.0, span * WATERMARK_SIZE[size] / unit))
        pdf.saveState()
        pdf.setFillColorRGB(*WATERMARK_COLORS[color])
        pdf.setFillAlpha(opacity / 100)
        pdf.translate(width / 2, height / 2)
        if layout == "diagonal":
            pdf.rotate(45)
        pdf.setFont(font, font_size)
        pdf.drawCentredString(0, -font_size * 0.35, text)
        pdf.restoreState()

    with _engine_errors("watermark_failed", "The watermark couldn't be added. The PDF may be damaged."):
        _apply_overlay(input_path, output_path, draw)


# ---------- passwords ----------


def protect_pdf(input_path: Path, output_path: Path, password: str) -> None:
    """Encrypt with AES-256. The same password opens the file."""
    with _engine_errors("protect_failed", "This PDF couldn't be protected. It may be damaged."):
        writer = PdfWriter(clone_from=str(input_path))
        writer.encrypt(password, algorithm="AES-256")
        _save(writer, output_path)


def inspect_locked_pdf(path: Path) -> None:
    """Check an upload for the Unlock tool: a real PDF that really is password-protected."""
    try:
        reader = PdfReader(str(path))
        encrypted = reader.is_encrypted
    except Exception as exc:
        raise AppError("pdf_damaged", "This PDF appears to be damaged or isn't a valid PDF.", 400) from exc
    if not encrypted:
        raise AppError(
            "pdf_not_encrypted",
            "This PDF isn't password-protected, so there is nothing to unlock. You can use it in any other tool.",
            400,
        )


def unlock_pdf(input_path: Path, output_path: Path, password: str, max_pages: int) -> None:
    """Remove the password from a PDF, using a password the user supplies."""
    with _engine_errors(
        "unlock_failed",
        "This PDF couldn't be unlocked. It may be damaged or use an unsupported kind of protection.",
    ):
        reader = PdfReader(str(input_path))
        if not reader.is_encrypted:
            raise AppError("pdf_not_encrypted", "This PDF isn't password-protected.", 400)
        if int(reader.decrypt(password)) == 0:
            raise AppError("wrong_password", "That password isn't correct. Check it and try again.", 400)
        if len(reader.pages) > max_pages:
            raise AppError(
                "pdf_too_many_pages",
                f"This PDF has {len(reader.pages)} pages. The limit is {max_pages}.",
                400,
            )
        writer = PdfWriter(clone_from=reader)
        _save(writer, output_path)


# ---------- metadata ----------


def read_metadata(path: Path) -> dict[str, str]:
    with _engine_errors("metadata_failed", "The document details couldn't be read."):
        info = PdfReader(str(path)).metadata
        result: dict[str, str] = {}
        for key, name in METADATA_FIELDS.items():
            value = info.get(name) if info is not None else None
            result[key] = str(value)[:500] if value else ""
        return result


def write_metadata(input_path: Path, output_path: Path, fields: dict[str, str]) -> None:
    """Set the standard document fields. A blank value clears that field."""
    with _engine_errors("metadata_failed", "The document details couldn't be updated."):
        writer = PdfWriter(clone_from=str(input_path))
        writer.add_metadata({METADATA_FIELDS[key]: value for key, value in fields.items()})
        _save(writer, output_path)