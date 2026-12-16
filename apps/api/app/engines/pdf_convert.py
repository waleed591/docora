import io
import logging
import re
from dataclasses import dataclass
from pathlib import Path

import pypdfium2 as pdfium
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt
from openpyxl import Workbook, load_workbook
from openpyxl.utils import get_column_letter
from PIL import Image
from pptx import Presentation
from pptx.enum.text import MSO_AUTO_SIZE
from pptx.util import Emu
from pptx.util import Pt as PptPt
from pypdf import PdfReader

from app.core.errors import AppError
from app.engines.pdf_layout import (
    BBox,
    Block,
    body_size,
    group_blocks,
    inside,
    mark_headings,
    read_image_boxes,
    read_lines,
    read_tables,
)
from app.engines.pdf_text import extract_page_text
from app.engines.render import _PDFIUM_LOCK

logger = logging.getLogger("docora.convert")

MAX_SHEETS = 200
EMU_PER_POINT = 12700
MAX_SLIDE_POINTS = 4000.0  # PowerPoint's largest slide is 56 inches
_BAD = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
_NUMBER = re.compile(r"^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$")


def clean(text: str) -> str:
    """Removes characters that Office files can't hold."""
    return _BAD.sub("", text)


def _plumber():
    try:
        import pdfplumber
    except ImportError as exc:
        raise AppError("converter_unavailable", "This converter isn't installed on the server.", 503) from exc
    return pdfplumber


@dataclass
class PageData:
    width: float
    height: float
    blocks: list[Block]
    tables: list[tuple[BBox, list[list[str]]]]
    images: list[BBox]


def _read_pages(source: Path, want_tables: bool = True) -> list[PageData]:
    pages: list[PageData] = []
    with _plumber().open(str(source)) as pdf:
        for page in pdf.pages:
            tables = read_tables(page) if want_tables else []
            lines = read_lines(page)
            if tables:
                lines = [
                    line
                    for line in lines
                    if not any(inside(box, (line.x0 + line.x1) / 2, (line.top + line.bottom) / 2) for box, _ in tables)
                ]
            pages.append(PageData(float(page.width), float(page.height), group_blocks(lines), tables, read_image_boxes(page)))
            flush = getattr(page, "flush_cache", None)
            if callable(flush):
                flush()
    return pages


def render_page_image(path: Path, index: int, dpi: int) -> Image.Image:
    with _PDFIUM_LOCK:
        document = pdfium.PdfDocument(str(path))
        try:
            page = document[index]
            try:
                return page.render(scale=dpi / 72).to_pil().convert("RGB")
            finally:
                page.close()
        finally:
            document.close()


def crop_boxes(path: Path, index: int, boxes: list[BBox], dpi: int = 150) -> list[bytes]:
    """PNG crops of regions of a page, for pictures that are placed in the converted file."""
    if not boxes:
        return []
    image = render_page_image(path, index, dpi)
    scale = dpi / 72
    crops: list[bytes] = []
    for x0, top, x1, bottom in boxes:
        left, upper = max(0, int(x0 * scale)), max(0, int(top * scale))
        right, lower = min(image.width, int(x1 * scale) + 1), min(image.height, int(bottom * scale) + 1)
        buffer = io.BytesIO()
        image.crop((left, upper, max(right, left + 1), max(lower, upper + 1))).save(buffer, "PNG")
        crops.append(buffer.getvalue())
    return crops


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _fail(exc: Exception, what: str) -> AppError:
    logger.exception("%s failed", what)
    return AppError("convert_failed", "The PDF couldn't be converted. It may be damaged or too complex.", 422)


# ---------------------------------------------------------------- Word

def _add_block(document, block: Block, base_x: float, page_width: float) -> None:
    text = clean(block.text)
    if block.heading:
        document.add_heading(text, level=block.heading)
        return
    paragraph = document.add_paragraph()
    run = paragraph.add_run(text)
    run.bold = block.bold or None
    run.italic = block.italic or None
    centre = (block.x0 + block.x1) / 2
    if block.x0 > base_x + 0.1 * page_width and abs(centre - page_width / 2) <= 0.03 * page_width:
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif block.x0 - base_x > 0.03 * page_width:
        paragraph.paragraph_format.left_indent = Pt(block.x0 - base_x)


def _add_table(document, rows: list[list[str]]) -> None:
    columns = max(len(row) for row in rows)
    table = document.add_table(rows=len(rows), cols=columns)
    table.style = "Table Grid"
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            table.cell(r, c).text = clean(value)
    document.add_paragraph()


def pdf_to_docx(source: Path, output: Path) -> None:
    try:
        pages = _read_pages(source)
        blocks = [block for page in pages for block in page.blocks]
        if not blocks and not any(page.tables for page in pages):
            raise AppError(
                "no_text_found",
                "This PDF has no text to convert. If it's a scan, run OCR PDF first, then try again.",
                422,
            )
        body = body_size(blocks)
        for page in pages:
            mark_headings(page.blocks, body)
        first = pages[0]
        base_x = min((b.x0 for b in blocks), default=54.0)
        left = _clamp(base_x, 18, 144)
        right = _clamp(first.width - max((b.x1 for b in blocks), default=first.width - 54), 18, 144)
        top = _clamp(min((b.top for b in blocks), default=54.0), 18, 144)
        bottom = _clamp(first.height - max((b.bottom for b in blocks), default=first.height - 54), 18, 144)

        document = Document()
        section = document.sections[0]
        section.page_width, section.page_height = Pt(first.width), Pt(first.height)
        section.left_margin, section.right_margin = Pt(left), Pt(right)
        section.top_margin, section.bottom_margin = Pt(top), Pt(bottom)
        document.styles["Normal"].font.size = Pt(_clamp(body, 9, 14))
        usable = max(first.width - left - right, 50.0)

        last = len(pages) - 1
        for index, page in enumerate(pages):
            crops = crop_boxes(source, index, page.images)
            items: list[tuple[float, str, object]] = [(b.top, "block", b) for b in page.blocks]
            items += [(box[1], "table", rows) for box, rows in page.tables]
            items += [(box[1], "image", (box, png)) for box, png in zip(page.images, crops)]
            if not items:
                note = document.add_paragraph()
                text = f"[Page {index + 1} has no text that could be extracted. It may be a scan, so run OCR PDF on it first.]"
                note.add_run(text).italic = True
            for _, kind, payload in sorted(items, key=lambda item: item[0]):
                if kind == "block":
                    _add_block(document, payload, base_x, first.width)  # type: ignore[arg-type]
                elif kind == "table":
                    _add_table(document, payload)  # type: ignore[arg-type]
                else:
                    box, png = payload  # type: ignore[misc]
                    document.add_picture(io.BytesIO(png), width=Pt(min(box[2] - box[0], usable)))
            if index < last:
                document.add_page_break()
        document.save(str(output))
    except AppError:
        raise
    except Exception as exc:
        raise _fail(exc, "pdf_to_docx") from exc


def validate_docx(path: Path) -> None:
    try:
        document = Document(str(path))
        if not (any(p.text.strip() for p in document.paragraphs) or document.tables or document.inline_shapes):
            raise ValueError("the document is empty")
    except Exception as exc:
        logger.error("The Word file failed its check: %s", exc)
        raise AppError("export_invalid", "The Word file didn't pass its check, so it was not saved. Please try again.", 422) from exc


# ---------------------------------------------------------------- Excel

def parse_number(text: str) -> int | float | None:
    """A number written plainly (1250, 1,250.50, -3). Leading zeros, long ids and anything with symbols stay text."""
    value = text.strip()
    if not _NUMBER.match(value):
        return None
    digits = value.replace(",", "")
    body = digits.lstrip("-")
    whole = body.split(".")[0]
    if (len(whole) > 1 and whole.startswith("0")) or len(whole) > 15:
        return None
    return float(digits) if "." in digits else int(digits)


def _write_sheet(workbook: Workbook, title: str, rows: list[list[str]], convert_numbers: bool) -> None:
    sheet = workbook.create_sheet(title[:31])
    columns = max(len(row) for row in rows)
    widths = [0] * columns
    for r, row in enumerate(rows, start=1):
        for c in range(columns):
            text = clean(row[c]) if c < len(row) else ""
            if not text:
                continue
            number = parse_number(text) if convert_numbers else None
            cell = sheet.cell(row=r, column=c + 1)
            if number is not None:
                cell.value = number
            else:
                cell.value = text[:32000]
                if text.startswith("="):
                    cell.data_type = "s"  # stays text, never a formula
            widths[c] = max(widths[c], len(text))
    for c, width in enumerate(widths, start=1):
        sheet.column_dimensions[get_column_letter(c)].width = min(60, max(10, width + 2))


def pdf_to_xlsx(source: Path, output: Path, text_strategy: bool, convert_numbers: bool) -> int:
    """Writes one sheet per table found. Returns how many tables there were."""
    try:
        workbook = Workbook()
        workbook.remove(workbook.active)
        count = 0
        with _plumber().open(str(source)) as pdf:
            for number, page in enumerate(pdf.pages, start=1):
                for position, (_, rows) in enumerate(read_tables(page, text_strategy), start=1):
                    count += 1
                    if count > MAX_SHEETS:
                        raise AppError("too_many_tables", f"This PDF has more than {MAX_SHEETS} tables. Use Split PDF first.", 422)
                    _write_sheet(workbook, f"P{number}-T{position}", rows, convert_numbers)
                flush = getattr(page, "flush_cache", None)
                if callable(flush):
                    flush()
        if count == 0:
            raise AppError(
                "no_tables_found",
                "No tables were found. Tables need ruled lines, or tick the option to also look for tables without lines. For other layouts use PDF to Word.",
                422,
            )
        workbook.save(str(output))
        return count
    except AppError:
        raise
    except Exception as exc:
        raise _fail(exc, "pdf_to_xlsx") from exc


def validate_xlsx(path: Path) -> None:
    try:
        workbook = load_workbook(io.BytesIO(path.read_bytes()))
        if not workbook.sheetnames:
            raise ValueError("no sheets")
    except Exception as exc:
        logger.error("The Excel file failed its check: %s", exc)
        raise AppError("export_invalid", "The Excel file didn't pass its check, so it was not saved. Please try again.", 422) from exc


# ---------------------------------------------------------------- PowerPoint

def _emu(points: float) -> Emu:
    return Emu(int(round(points * EMU_PER_POINT)))


def _new_presentation(width: float, height: float):
    cap = min(1.0, MAX_SLIDE_POINTS / max(width, height))
    presentation = Presentation()
    slide_w, slide_h = width * cap, height * cap
    presentation.slide_width, presentation.slide_height = _emu(slide_w), _emu(slide_h)
    return presentation, slide_w, slide_h


def _pptx_pictures(source: Path, output: Path, dpi: int, total: int) -> None:
    presentation = None
    for index in range(total):
        image = render_page_image(source, index, dpi)
        width, height = image.width * 72 / dpi, image.height * 72 / dpi
        if presentation is None:
            presentation, slide_w, slide_h = _new_presentation(width, height)
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        fit = min(slide_w / width, slide_h / height)
        pic_w, pic_h = width * fit, height * fit
        buffer = io.BytesIO()
        image.save(buffer, "JPEG", quality=88)
        buffer.seek(0)
        slide.shapes.add_picture(buffer, _emu((slide_w - pic_w) / 2), _emu((slide_h - pic_h) / 2), _emu(pic_w), _emu(pic_h))
        text, _ = extract_page_text(source, index + 1)
        if text.strip():
            slide.notes_slide.notes_text_frame.text = clean(text)[:5000]
    presentation.save(str(output))  # type: ignore[union-attr]


def _pptx_text(source: Path, output: Path) -> None:
    pages = _read_pages(source, want_tables=False)
    if not any(page.blocks for page in pages):
        raise AppError("no_text_found", "This PDF has no text to convert. If it's a scan, use the pictures mode, or run OCR PDF first.", 422)
    presentation = None
    for index, page in enumerate(pages):
        if presentation is None:
            presentation, slide_w, slide_h = _new_presentation(page.width, page.height)
        slide = presentation.slides.add_slide(presentation.slide_layouts[6])
        fit = min(slide_w / page.width, slide_h / page.height)
        offset_x, offset_y = (slide_w - page.width * fit) / 2, (slide_h - page.height * fit) / 2

        boxes = page.images[:10]
        for box, png in zip(boxes, crop_boxes(source, index, boxes)):
            slide.shapes.add_picture(
                io.BytesIO(png),
                _emu(offset_x + box[0] * fit),
                _emu(offset_y + box[1] * fit),
                _emu((box[2] - box[0]) * fit),
                _emu((box[3] - box[1]) * fit),
            )

        def add_text(text: str, x: float, y: float, w: float, h: float, size: float, bold: bool, italic: bool) -> None:
            left, top = offset_x + x * fit, offset_y + y * fit
            frame_shape = slide.shapes.add_textbox(_emu(left), _emu(top), _emu(min(w * fit * 1.1 + 4, slide_w - left)), _emu(h * fit * 1.1))
            frame = frame_shape.text_frame
            frame.word_wrap = True
            frame.auto_size = MSO_AUTO_SIZE.NONE
            frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = Emu(0)
            run = frame.paragraphs[0].add_run()
            run.text = clean(text)
            run.font.size = PptPt(max(6.0, size * fit))
            run.font.bold = bold or None
            run.font.italic = italic or None

        for block in page.blocks:
            add_text(block.text, block.x0, block.top, block.x1 - block.x0, block.bottom - block.top, block.size, block.bold or block.heading > 0, block.italic)
        if not page.blocks:
            add_text(f"[Page {index + 1} has no text that could be extracted. It may be a scan.]", 36, 36, page.width - 72, 30, 12, False, True)
    presentation.save(str(output))  # type: ignore[union-attr]


def pdf_to_pptx(source: Path, output: Path, mode: str, dpi: int) -> None:
    try:
        if mode == "text":
            _pptx_text(source, output)
        else:
            _pptx_pictures(source, output, dpi, len(PdfReader(str(source)).pages))
    except AppError:
        raise
    except Exception as exc:
        raise _fail(exc, "pdf_to_pptx") from exc


def validate_pptx(path: Path, expected_slides: int) -> None:
    try:
        count = len(Presentation(str(path)).slides)
        if count != expected_slides:
            raise ValueError(f"expected {expected_slides} slides but found {count}")
    except Exception as exc:
        logger.error("The PowerPoint file failed its check: %s", exc)
        raise AppError("export_invalid", "The PowerPoint file didn't pass its check, so it was not saved. Please try again.", 422) from exc