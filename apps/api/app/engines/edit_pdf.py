import io
import logging
import math
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Union

import fitz  # PyMuPDF
from PIL import Image
from pypdf import PdfReader, PdfWriter, Transformation
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

from app.core.errors import AppError
from app.engines.annotate import MarkupObject, NoteObject, add_annotations
from app.engines.images import _check_total_pixels, _open
from app.engines.pdf_edit import _engine_errors, ensure_latin_text
from app.engines.render import render_thumbnail_png

logger = logging.getLogger("docora.edit_pdf")

LINE_HEIGHT = 1.2
BASELINE_RATIO = 0.947
UNDERLINE_OFFSET = 0.12
UNDERLINE_THICKNESS = 0.07
MIN_UNDERLINE = 0.5
ARROW_MIN_HEAD = 8.0
ARROW_HEAD_FACTOR = 4.0
ARROW_HALF_WIDTH = 0.4
MAX_VALIDATED_PAGES = 25
PX_PER_PT = 300 / 72
JPEG_QUALITY = 88

Color = tuple[float, float, float]
Point = tuple[float, float]
Crop = tuple[float, float, float, float]


@dataclass(frozen=True)
class TextObject:
    page: int
    x: float
    y: float
    text: str
    size: float
    color: Color
    bold: bool = False
    italic: bool = False
    underline: bool = False
    align: str = "left"
    font: str = "helvetica"


@dataclass(frozen=True)
class LineObject:
    page: int
    x1: float
    y1: float
    x2: float
    y2: float
    color: Color
    width: float
    arrow: bool = False


@dataclass(frozen=True)
class BoxObject:
    kind: str
    page: int
    x: float
    y: float
    w: float
    h: float
    color: Color
    width: float
    fill: Color | None = None


@dataclass(frozen=True)
class PathObject:
    page: int
    points: tuple[Point, ...]
    color: Color
    width: float


@dataclass(frozen=True)
class ImageObject:
    page: int
    x: float
    y: float
    w: float
    h: float
    rotation: float
    path: Path
    crop: Crop = (0.0, 0.0, 0.0, 0.0)
    photo: bool = False


@dataclass(frozen=True)
class ReplaceTextObject:
    """Replace a line of existing text in-place.

    Removes the original text inside `rect` (via PyMuPDF redaction with
    no fill — no black bar) and inserts `text` at the original span's
    baseline using the original font, size, and colour.

    Fonts that can't be embedded are substituted with the closest
    base-14 PDF font (Helvetica/Times/Courier).
    """

    page: int
    rect: tuple[float, float, float, float]
    text: str
    dx: float = 0.0
    dy: float = 0.0
    size: float | None = None
    color: Color | None = None
    font: str | None = None
    bold: bool = False
    italic: bool = False
    underline: bool = False
    align: str = "left"


EditObject = Union[
    TextObject,
    LineObject,
    BoxObject,
    PathObject,
    ImageObject,
    MarkupObject,
    NoteObject,
    ReplaceTextObject,
]


def normalize_text(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n").replace("\t", "    ")


def check_text(text: str) -> None:
    ensure_latin_text(text)
    if any((ord(ch) < 32 and ch != "\n") or ord(ch) == 127 for ch in text):
        raise AppError(
            "unsupported_characters",
            "The text contains characters that can't be saved. Remove any unusual symbols and try again.",
            400,
        )


def hex_to_rgb(value: str) -> Color:
    return (int(value[1:3], 16) / 255, int(value[3:5], 16) / 255, int(value[5:7], 16) / 255)


def arrow_geometry(x1: float, y1: float, x2: float, y2: float, width: float) -> tuple[Point, Point, Point, Point] | None:
    length = math.hypot(x2 - x1, y2 - y1)
    if length < 1e-6:
        return None
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    head = min(max(ARROW_MIN_HEAD, width * ARROW_HEAD_FACTOR), length)
    base = (x2 - ux * head, y2 - uy * head)
    half = head * ARROW_HALF_WIDTH
    left = (base[0] - uy * half, base[1] + ux * half)
    right = (base[0] + uy * half, base[1] - ux * half)
    return base, (x2, y2), left, right


def crop_box(size: tuple[int, int], crop: Crop) -> tuple[int, int, int, int]:
    width, height = size
    left, top, right, bottom = crop
    box_left = min(round(left * width), width - 1)
    box_top = min(round(top * height), height - 1)
    box_right = min(max(box_left + 1, width - round(right * width)), width)
    box_bottom = min(max(box_top + 1, height - round(bottom * height)), height)
    return box_left, box_top, box_right, box_bottom


def fit_resolution(src_width: int, src_height: int, box_width: float, box_height: float) -> tuple[int, int]:
    scale = min(1.0, box_width * PX_PER_PT / src_width, box_height * PX_PER_PT / src_height)
    return max(1, round(src_width * scale)), max(1, round(src_height * scale))


def _prepare_images(objects: list[EditObject]) -> dict[ImageObject, ImageReader]:
    images = [obj for obj in objects if isinstance(obj, ImageObject)]
    if not images:
        return {}
    _check_total_pixels(sorted({obj.path for obj in images}))

    decoded: dict[Path, Image.Image] = {}
    prepared: dict[ImageObject, ImageReader] = {}
    try:
        for obj in images:
            if obj in prepared:
                continue
            base = decoded.get(obj.path)
            if base is None:
                base = _open(obj.path, keep_alpha=True)
                decoded[obj.path] = base
            piece = base.crop(crop_box(base.size, obj.crop))
            size = fit_resolution(piece.width, piece.height, obj.w, obj.h)
            if size != piece.size:
                piece = piece.resize(size, Image.Resampling.LANCZOS)
            if obj.photo and piece.mode == "RGB":
                buffer = io.BytesIO()
                piece.save(buffer, "JPEG", quality=JPEG_QUALITY, optimize=True)
                buffer.seek(0)
                prepared[obj] = ImageReader(buffer)
            else:
                prepared[obj] = ImageReader(piece)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("Could not prepare an image")
        raise AppError("image_damaged", "An image couldn't be read. It may be damaged.", 422) from exc
    return prepared


_FONT_FAMILIES = {
    "helvetica": ("Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"),
    "times": ("Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"),
    "courier": ("Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"),
}


def _font_name(font: str, bold: bool, italic: bool) -> str:
    plain, bold_name, italic_name, both = _FONT_FAMILIES.get(font, _FONT_FAMILIES["helvetica"])
    if bold and italic:
        return both
    if bold:
        return bold_name
    if italic:
        return italic_name
    return plain


def _draw_text(pdf: canvas.Canvas, obj: TextObject, page_height: float) -> None:
    font = _font_name(obj.font, obj.bold, obj.italic)
    pdf.setFont(font, obj.size)
    pdf.setFillColorRGB(*obj.color)
    pdf.setStrokeColorRGB(*obj.color)

    lines = obj.text.split("\n")
    widths = [stringWidth(line, font, obj.size) for line in lines]
    box_width = max(widths, default=0.0)
    thickness = max(MIN_UNDERLINE, obj.size * UNDERLINE_THICKNESS)

    for index, (line, width) in enumerate(zip(lines, widths)):
        if not line:
            continue
        if obj.align == "center":
            offset = (box_width - width) / 2
        elif obj.align == "right":
            offset = box_width - width
        else:
            offset = 0.0
        baseline_from_top = obj.y + BASELINE_RATIO * obj.size + index * LINE_HEIGHT * obj.size
        left = obj.x + offset
        pdf.drawString(left, page_height - baseline_from_top, line)
        if obj.underline:
            centre_from_top = baseline_from_top + obj.size * UNDERLINE_OFFSET + thickness / 2
            pdf.setLineWidth(thickness)
            pdf.setLineCap(0)
            pdf.line(left, page_height - centre_from_top, left + width, page_height - centre_from_top)


def _stroke_style(pdf: canvas.Canvas, color: Color, width: float) -> None:
    pdf.setStrokeColorRGB(*color)
    pdf.setLineWidth(width)
    pdf.setLineCap(1)
    pdf.setLineJoin(1)


def _draw_line(pdf: canvas.Canvas, obj: LineObject, page_height: float) -> None:
    _stroke_style(pdf, obj.color, obj.width)
    if not obj.arrow:
        pdf.line(obj.x1, page_height - obj.y1, obj.x2, page_height - obj.y2)
        return
    geometry = arrow_geometry(obj.x1, obj.y1, obj.x2, obj.y2, obj.width)
    if geometry is None:
        return
    base, tip, left, right = geometry
    if math.hypot(base[0] - obj.x1, base[1] - obj.y1) > 1e-6:
        pdf.line(obj.x1, page_height - obj.y1, base[0], page_height - base[1])
    pdf.setFillColorRGB(*obj.color)
    head = pdf.beginPath()
    head.moveTo(tip[0], page_height - tip[1])
    head.lineTo(left[0], page_height - left[1])
    head.lineTo(right[0], page_height - right[1])
    head.close()
    pdf.drawPath(head, stroke=0, fill=1)


def _draw_box(pdf: canvas.Canvas, obj: BoxObject, page_height: float) -> None:
    _stroke_style(pdf, obj.color, obj.width)
    if obj.fill is not None:
        pdf.setFillColorRGB(*obj.fill)
    filled = 1 if obj.fill is not None else 0
    bottom = page_height - obj.y - obj.h
    if obj.kind == "ellipse":
        pdf.ellipse(obj.x, bottom, obj.x + obj.w, bottom + obj.h, stroke=1, fill=filled)
    else:
        pdf.rect(obj.x, bottom, obj.w, obj.h, stroke=1, fill=filled)


def _draw_path(pdf: canvas.Canvas, obj: PathObject, page_height: float) -> None:
    _stroke_style(pdf, obj.color, obj.width)
    path = pdf.beginPath()
    first_x, first_y = obj.points[0]
    path.moveTo(first_x, page_height - first_y)
    for x, y in obj.points[1:]:
        path.lineTo(x, page_height - y)
    pdf.drawPath(path, stroke=1, fill=0)


def _draw_image(pdf: canvas.Canvas, obj: ImageObject, reader: ImageReader, page_height: float) -> None:
    centre_x = obj.x + obj.w / 2
    centre_y = page_height - (obj.y + obj.h / 2)
    pdf.saveState()
    pdf.translate(centre_x, centre_y)
    if obj.rotation:
        pdf.rotate(-obj.rotation)
    pdf.drawImage(reader, -obj.w / 2, -obj.h / 2, obj.w, obj.h, mask="auto")
    pdf.restoreState()


def _draw_object(pdf: canvas.Canvas, obj: EditObject, page_height: float, images: dict[ImageObject, ImageReader]) -> None:
    if isinstance(obj, TextObject):
        _draw_text(pdf, obj, page_height)
    elif isinstance(obj, LineObject):
        _draw_line(pdf, obj, page_height)
    elif isinstance(obj, BoxObject):
        _draw_box(pdf, obj, page_height)
    elif isinstance(obj, ImageObject):
        _draw_image(pdf, obj, images[obj], page_height)
    elif isinstance(obj, PathObject):
        _draw_path(pdf, obj, page_height)


def apply_edits(input_path: Path, output_path: Path, objects: list[EditObject]) -> list[int]:
    annotations = [obj for obj in objects if isinstance(obj, (MarkupObject, NoteObject))]
    overlay_objects = [
        obj for obj in objects
        if not isinstance(obj, (MarkupObject, NoteObject, ReplaceTextObject))
    ]

    by_page: dict[int, list[EditObject]] = defaultdict(list)
    for obj in overlay_objects:
        by_page[obj.page].append(obj)
    overlay_pages = sorted(by_page)
    edited = sorted(set(overlay_pages) | {obj.page for obj in annotations})

    with _engine_errors("edit_failed", "Your changes couldn't be applied. The PDF may be damaged."):
        images = _prepare_images(overlay_objects)
        writer = PdfWriter(clone_from=str(input_path))

        if overlay_pages:
            boxes: dict[int, tuple[float, float, float, float]] = {}
            for number in overlay_pages:
                page = writer.pages[number - 1]
                page.transfer_rotation_to_content()
                box = page.cropbox
                boxes[number] = (float(box.left), float(box.bottom), float(box.width), float(box.height))

            buffer = io.BytesIO()
            first = boxes[overlay_pages[0]]
            pdf = canvas.Canvas(buffer, pagesize=(first[2], first[3]))
            for number in overlay_pages:
                _left, _bottom, width, height = boxes[number]
                pdf.setPageSize((width, height))
                drawings = [obj for obj in by_page[number] if not isinstance(obj, TextObject)]
                texts = [obj for obj in by_page[number] if isinstance(obj, TextObject)]
                for obj in drawings + texts:
                    _draw_object(pdf, obj, height, images)
                pdf.showPage()
            pdf.save()
            buffer.seek(0)
            overlay = PdfReader(buffer)

            for number, layer in zip(overlay_pages, overlay.pages):
                left, bottom, _width, _height = boxes[number]
                writer.pages[number - 1].merge_transformed_page(layer, Transformation().translate(left, bottom))

        add_annotations(writer, annotations)

        with open(output_path, "wb") as handle:
            writer.write(handle)
    return edited


# ---------------------------------------------------------------------------
# True text replacement — removes original text, inserts new with matching style
# ---------------------------------------------------------------------------

def _map_font(
    span_font: str,
    flags: int,
    explicit_font: str | None = None,
    bold_override: bool = False,
    italic_override: bool = False,
) -> str:
    """Map original PDF font/style or explicit overrides to a base-14 font."""
    name = (explicit_font or span_font or "").lower().replace(" ", "-")
    bold = bold_override or bool(flags & 16) or "bold" in name or "black" in name or "heavy" in name
    italic = italic_override or bool(flags & 2) or "italic" in name or "oblique" in name or "slant" in name

    if "courier" in name or "mono" in name:
        return "cobi" if bold and italic else "cobo" if bold else "coit" if italic else "cour"
    if "times" in name or ("serif" in name and "sans" not in name):
        return "tibi" if bold and italic else "tibo" if bold else "tiit" if italic else "tiro"
    return "hebi" if bold and italic else "hebo" if bold else "heit" if italic else "helv"


def _int_to_rgb(color: int) -> tuple[float, float, float]:
    r = (color >> 16) & 0xFF
    g = (color >> 8) & 0xFF
    b = color & 0xFF
    return (r / 255.0, g / 255.0, b / 255.0)


def _find_spans(page: fitz.Page, rect: fitz.Rect) -> list[dict]:
    """Find text spans intersecting the selected replacement rectangle."""
    try:
        blocks = page.get_text("dict").get("blocks", [])
    except Exception:
        return []
    spans: list[dict] = []
    for block in blocks:
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                if fitz.Rect(span["bbox"]).intersects(rect):
                    spans.append(span)
    return spans


def replace_text_spans(
    source: Path,
    output: Path,
    replacements: list[ReplaceTextObject],
) -> list[int]:
    """Redact matching text spans and reinsert replacement text with styling."""
    if not replacements:
        return []
    doc = fitz.open(str(source))
    inserts: list[tuple[int, tuple[float, float], str, str, float, Color, float, float, fitz.Rect, str, bool]] = []
    pages_touched: set[int] = set()
    try:
        for rep in replacements:
            page_number = rep.page
            if page_number < 1 or page_number > len(doc):
                logger.warning("Skipping replace on invalid page %d", page_number)
                continue
            page = doc[page_number - 1]
            target = fitz.Rect(*rep.rect)
            spans = _find_spans(page, target)
            if not spans:
                logger.warning(
                    "No text span found under the replacement rect on page %d; skipping",
                    page_number,
                )
                continue

            first = spans[0]
            size = rep.size if rep.size is not None else float(first.get("size", 11))
            color = rep.color if rep.color is not None else _int_to_rgb(first.get("color", 0))
            font_code = _map_font(
                first.get("font", ""),
                first.get("flags", 0),
                explicit_font=rep.font,
                bold_override=rep.bold,
                italic_override=rep.italic,
            )
            origin = first.get("origin", (0.0, 0.0))
            union_rect = fitz.Rect(first["bbox"])
            for span in spans[1:]:
                union_rect |= fitz.Rect(span["bbox"])

            inserts.append((
                page_number, tuple(origin), rep.text, font_code, size, color,
                rep.dx, rep.dy, union_rect, rep.align, rep.underline,
            ))
            # Remove selected original spans without painting a black bar.
            for span in spans:
                page.add_redact_annot(fitz.Rect(span["bbox"]), fill=False, cross_out=False)
            pages_touched.add(page_number)

        for page_num in pages_touched:
            doc[page_num - 1].apply_redactions(images=0, graphics=0, text=0)

        for page_num, origin, text, font_code, size, color, dx, dy, union_rect, align, underline in inserts:
            page = doc[page_num - 1]
            try:
                x = float(origin[0]) + dx
                y = float(origin[1]) + dy
                if align in ("center", "right"):
                    text_width = fitz.get_text_length(text, fontname=font_code, fontsize=size)
                    if align == "center":
                        x = union_rect.x0 + dx + (union_rect.width - text_width) / 2
                    else:
                        x = union_rect.x0 + dx + (union_rect.width - text_width)
                page.insert_text((x, y), text, fontname=font_code, fontsize=size, color=color)
                if underline:
                    text_width = fitz.get_text_length(text, fontname=font_code, fontsize=size)
                    line_y = y + size * 0.12
                    page.draw_line((x, line_y), (x + text_width, line_y), color=color, width=max(0.5, size * 0.06))
            except Exception as exc:
                logger.exception("insert_text failed on page %d", page_num)
                raise AppError("text_replace_failed", "Replacement text could not be inserted. The PDF was not saved.", 422) from exc

        doc.save(str(output), garbage=4, deflate=True, incremental=False)
    finally:
        doc.close()
    return sorted(pages_touched)


def validate_output(
    path: Path,
    expected_pages: int,
    edited_pages: list[int],
    min_annotations: dict[int, int] | None = None,
) -> None:
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            raise ValueError("the result is encrypted")
        if len(reader.pages) != expected_pages:
            raise ValueError(f"expected {expected_pages} pages but found {len(reader.pages)}")
        for number in edited_pages[:MAX_VALIDATED_PAGES]:
            render_thumbnail_png(path, number, 120)
        for number, minimum in (min_annotations or {}).items():
            annots = reader.pages[number - 1].get("/Annots")
            found = len(annots.get_object()) if annots is not None else 0
            if found < minimum:
                raise ValueError(f"page {number} should hold at least {minimum} annotations but holds {found}")
    except Exception as exc:
        logger.error("The edited PDF failed its integrity check: %s", exc)
        raise AppError(
            "export_invalid",
            "The edited PDF didn't pass its integrity check, so it was not saved. Please try again.",
            422,
        ) from exc
