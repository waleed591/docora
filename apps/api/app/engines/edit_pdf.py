import io
import logging
import math
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Union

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

# These numbers are shared with the editor in the browser (src/lib/editor), so the page you see matches the file you save.
LINE_HEIGHT = 1.2  # line spacing, as a multiple of the font size
BASELINE_RATIO = 0.947  # distance from the top of a line to its baseline, as a multiple of the font size
UNDERLINE_OFFSET = 0.12  # gap between the baseline and the top of an underline, as a multiple of the font size
UNDERLINE_THICKNESS = 0.07  # underline thickness, as a multiple of the font size
MIN_UNDERLINE = 0.5  # and never thinner than this many points
ARROW_MIN_HEAD = 8.0  # arrow head length in points, at least this
ARROW_HEAD_FACTOR = 4.0  # and at least this many times the line width
ARROW_HALF_WIDTH = 0.4  # half the width of the arrow head, as a multiple of its length
MAX_VALIDATED_PAGES = 25
PX_PER_PT = 300 / 72  # images are kept at no more than about 300 DPI at the size they are placed
JPEG_QUALITY = 88

Color = tuple[float, float, float]
Point = tuple[float, float]
Crop = tuple[float, float, float, float]  # left, top, right, bottom, as fractions of the image


@dataclass(frozen=True)
class TextObject:
    """Text placed on a page. x and y are points from the top-left of the page as a reader sees it."""

    page: int
    x: float
    y: float
    text: str
    size: float
    color: Color
    bold: bool = False
    italic: bool = False
    underline: bool = False
    align: str = "left"  # "left", "center" or "right", relative to the widest line
    font: str = "helvetica"  # "helvetica", "times" or "courier"


@dataclass(frozen=True)
class LineObject:
    """A line, or an arrow with its head at (x2, y2)."""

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
    """A rectangle or ellipse inside the box whose top-left corner is (x, y)."""

    kind: str  # "rect" or "ellipse"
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
    """A freehand stroke through the given points."""

    page: int
    points: tuple[Point, ...]
    color: Color
    width: float


@dataclass(frozen=True)
class ImageObject:
    """An image in the box whose top-left corner is (x, y), turned clockwise about its centre by rotation degrees."""

    page: int
    x: float
    y: float
    w: float
    h: float
    rotation: float
    path: Path
    crop: Crop = (0.0, 0.0, 0.0, 0.0)
    photo: bool = False  # a JPEG photo, which is embedded as a JPEG rather than as lossless pixels


EditObject = Union[TextObject, LineObject, BoxObject, PathObject, ImageObject, MarkupObject, NoteObject]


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


def hex_to_rgb(value: str) -> Color:
    """#rrggbb as three numbers from 0 to 1."""
    return (int(value[1:3], 16) / 255, int(value[3:5], 16) / 255, int(value[5:7], 16) / 255)


def arrow_geometry(x1: float, y1: float, x2: float, y2: float, width: float) -> tuple[Point, Point, Point, Point] | None:
    """The corners of an arrow head, in the same top-left coordinates as the arrow.

    Returns (base, tip, left, right), or None for an arrow with no length. The head is never longer than the arrow.
    The shaft runs from the start to the base, and the head is the triangle tip-left-right.
    """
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
    """The pixel box (left, top, right, bottom) left after cropping an image of this size. Never empty."""
    width, height = size
    left, top, right, bottom = crop
    box_left = min(round(left * width), width - 1)
    box_top = min(round(top * height), height - 1)
    box_right = min(max(box_left + 1, width - round(right * width)), width)
    box_bottom = min(max(box_top + 1, height - round(bottom * height)), height)
    return box_left, box_top, box_right, box_bottom


def fit_resolution(src_width: int, src_height: int, box_width: float, box_height: float) -> tuple[int, int]:
    """The pixel size to keep an image at: reduced to about 300 DPI for the size it is placed, never enlarged."""
    scale = min(1.0, box_width * PX_PER_PT / src_width, box_height * PX_PER_PT / src_height)
    return max(1, round(src_width * scale)), max(1, round(src_height * scale))


def _prepare_images(objects: list[EditObject]) -> dict[ImageObject, ImageReader]:
    """Decode, crop and size every placed image once, ready to draw."""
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
                base = _open(obj.path, keep_alpha=True)  # also applies a phone photo's rotation tag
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
            continue  # a blank line draws nothing but still takes up its height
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
    pdf.setLineCap(1)  # round
    pdf.setLineJoin(1)  # round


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
    """Draw an image turned about its centre. A positive angle turns it clockwise, as it looks on screen."""
    centre_x = obj.x + obj.w / 2
    centre_y = page_height - (obj.y + obj.h / 2)
    pdf.saveState()
    pdf.translate(centre_x, centre_y)
    if obj.rotation:
        pdf.rotate(-obj.rotation)  # PDF angles turn anticlockwise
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
    else:
        _draw_path(pdf, obj, page_height)


def apply_edits(input_path: Path, output_path: Path, objects: list[EditObject]) -> list[int]:
    """Draw the objects on their pages. Returns the numbers of the pages that were changed.

    Only edited pages are touched. Pages with text, drawings or images are turned upright first, so the overlay is
    drawn in the orientation the reader sees. On each page the drawings and images go down first, in the order they
    were made, and the text boxes go on top. Highlights, underlines, strikethroughs and notes are then added as real
    PDF annotations, which are placed using the page's rotation at that point.
    """
    annotations = [obj for obj in objects if isinstance(obj, (MarkupObject, NoteObject))]
    overlay_objects = [obj for obj in objects if not isinstance(obj, (MarkupObject, NoteObject))]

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


def validate_output(
    path: Path,
    expected_pages: int,
    edited_pages: list[int],
    min_annotations: dict[int, int] | None = None,
) -> None:
    """Check the saved file before it is offered: it opens, it has every page, the edited pages draw,
    and every annotated page holds at least the annotations it should."""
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