from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf.generic import (
    ArrayObject,
    BooleanObject,
    DecodedStreamObject,
    DictionaryObject,
    FloatObject,
    NameObject,
    NumberObject,
    TextStringObject,
)

Color = tuple[float, float, float]
Rect4 = tuple[float, float, float, float]
Point = tuple[float, float]
Box = tuple[float, float, float, float]  # left, bottom, width, height of the visible page area

# These are shared with the editor (src/lib/editor/markup.ts), so what you see is what is saved.
NOTE_SIZE = 20.0
NOTE_BORDER: Color = (0.353, 0.275, 0.0)
LINE_FACTOR = 0.07
LINE_MIN = 0.75
LINE_MAX = 2.0
RECT_PAD = 1.0
MAX_COMMENT = 2000
FLAG_PRINT = 4


@dataclass(frozen=True)
class MarkupObject:
    """A highlight, underline or strikethrough over rectangles given in points from the top-left of the page as displayed."""

    kind: str  # "highlight", "underline" or "strikeout"
    page: int
    rects: tuple[Rect4, ...]
    color: Color
    comment: str = ""


@dataclass(frozen=True)
class NoteObject:
    """A sticky note whose icon has its top-left corner at (x, y), in points as displayed."""

    page: int
    x: float
    y: float
    text: str
    color: Color


def markup_line_width(rect: Rect4) -> float:
    return min(LINE_MAX, max(LINE_MIN, (rect[3] - rect[1]) * LINE_FACTOR))


def clean_comment(text: str) -> str:
    """Line endings become \\n, control characters other than tab and new line are dropped, and the length is capped."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    kept = [ch for ch in text if ch in "\n\t" or (ord(ch) >= 32 and ord(ch) != 127)]
    return "".join(kept)[:MAX_COMMENT]


def display_to_user(x: float, y: float, box: Box, rotation: int) -> Point:
    """Turns a point measured from the top-left of the page as displayed into the page's own (unturned) coordinates."""
    left, bottom, width, height = box
    turn = rotation % 360
    if turn == 90:
        return left + y, bottom + x
    if turn == 180:
        return left + width - x, bottom + y
    if turn == 270:
        return left + width - y, bottom + height - x
    return left + x, bottom + height - y


def _num(value: float) -> str:
    return f"{value:.4f}"


def _register(writer: PdfWriter, stream: DecodedStreamObject):
    adder = getattr(writer, "_add_object", None) or getattr(writer, "add_object")
    return adder(stream)


def _form(writer: PdfWriter, bbox: list[float], content: str, resources: DictionaryObject | None = None):
    stream = DecodedStreamObject()
    stream.set_data(content.encode("ascii"))
    stream[NameObject("/Type")] = NameObject("/XObject")
    stream[NameObject("/Subtype")] = NameObject("/Form")
    stream[NameObject("/BBox")] = ArrayObject([FloatObject(value) for value in bbox])
    if resources is not None:
        stream[NameObject("/Resources")] = resources
    return _register(writer, stream)


def _floats(values: list[float]) -> ArrayObject:
    return ArrayObject([FloatObject(value) for value in values])


def _polygon(points: list[Point], operator: str) -> str:
    first, rest = points[0], points[1:]
    path = f"{_num(first[0])} {_num(first[1])} m " + " ".join(f"{_num(x)} {_num(y)} l" for x, y in rest)
    return f"{path} h {operator}"


def _markup_annotation(writer: PdfWriter, obj: MarkupObject, box: Box, rotation: int) -> DictionaryObject:
    def user(x: float, y: float) -> Point:
        return display_to_user(x, y, box, rotation)

    # Corners in the order viewers expect: top-left, top-right, bottom-left, bottom-right.
    quads = [(user(x0, y0), user(x1, y0), user(x0, y1), user(x1, y1)) for x0, y0, x1, y1 in obj.rects]
    xs = [point[0] for quad in quads for point in quad]
    ys = [point[1] for quad in quads for point in quad]
    rect = [min(xs) - RECT_PAD, min(ys) - RECT_PAD, max(xs) + RECT_PAD, max(ys) + RECT_PAD]
    red, green, blue = obj.color

    resources: DictionaryObject | None = None
    if obj.kind == "highlight":
        operations = ["/GS gs", f"{_num(red)} {_num(green)} {_num(blue)} rg"]
        for top_left, top_right, bottom_left, bottom_right in quads:
            operations.append(_polygon([top_left, top_right, bottom_right, bottom_left], "f"))
        graphics_state = DictionaryObject(
            {NameObject("/Type"): NameObject("/ExtGState"), NameObject("/BM"): NameObject("/Multiply")}
        )
        resources = DictionaryObject(
            {NameObject("/ExtGState"): DictionaryObject({NameObject("/GS"): graphics_state})}
        )
    else:
        operations = [f"{_num(red)} {_num(green)} {_num(blue)} RG", "0 J"]
        for x0, y0, x1, y1 in obj.rects:
            width = markup_line_width((x0, y0, x1, y1))
            y = y1 - width / 2 if obj.kind == "underline" else (y0 + y1) / 2
            start, end = user(x0, y), user(x1, y)
            operations.append(f"{_num(width)} w {_num(start[0])} {_num(start[1])} m {_num(end[0])} {_num(end[1])} l S")

    appearance = _form(writer, rect, "\n".join(operations), resources)
    subtype = {"highlight": "/Highlight", "underline": "/Underline", "strikeout": "/StrikeOut"}[obj.kind]
    annotation = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Annot"),
            NameObject("/Subtype"): NameObject(subtype),
            NameObject("/Rect"): _floats(rect),
            NameObject("/QuadPoints"): _floats([value for quad in quads for point in quad for value in point]),
            NameObject("/C"): _floats([red, green, blue]),
            NameObject("/F"): NumberObject(FLAG_PRINT),
            NameObject("/AP"): DictionaryObject({NameObject("/N"): appearance}),
        }
    )
    if obj.comment:
        annotation[NameObject("/Contents")] = TextStringObject(obj.comment.replace("\n", "\r"))
    return annotation


def _note_annotation(writer: PdfWriter, obj: NoteObject, box: Box, rotation: int) -> DictionaryObject:
    def user(x: float, y: float) -> Point:
        return display_to_user(x, y, box, rotation)

    size = NOTE_SIZE
    corners = [user(obj.x, obj.y), user(obj.x + size, obj.y), user(obj.x + size, obj.y + size), user(obj.x, obj.y + size)]
    inner = [
        user(obj.x + 0.5, obj.y + 0.5),
        user(obj.x + size - 0.5, obj.y + 0.5),
        user(obj.x + size - 0.5, obj.y + size - 0.5),
        user(obj.x + 0.5, obj.y + size - 0.5),
    ]
    xs = [point[0] for point in corners]
    ys = [point[1] for point in corners]
    rect = [min(xs), min(ys), max(xs), max(ys)]
    red, green, blue = obj.color
    border = " ".join(_num(value) for value in NOTE_BORDER)

    # Everything is drawn in the displayed frame, so the icon stays upright when the page is turned.
    operations = [f"{_num(red)} {_num(green)} {_num(blue)} rg", _polygon(corners, "f"), f"{border} RG 1 w", _polygon(inner, "S")]
    for line_y in (6.0, 10.0, 14.0):
        start, end = user(obj.x + 4, obj.y + line_y), user(obj.x + 16, obj.y + line_y)
        operations.append(f"{_num(start[0])} {_num(start[1])} m {_num(end[0])} {_num(end[1])} l S")

    appearance = _form(writer, rect, "\n".join(operations))
    return DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Annot"),
            NameObject("/Subtype"): NameObject("/Text"),
            NameObject("/Rect"): _floats(rect),
            NameObject("/Contents"): TextStringObject(obj.text.replace("\n", "\r")),
            NameObject("/Name"): NameObject("/Comment"),
            NameObject("/C"): _floats([red, green, blue]),
            NameObject("/Open"): BooleanObject(False),
            NameObject("/F"): NumberObject(FLAG_PRINT),
            NameObject("/AP"): DictionaryObject({NameObject("/N"): appearance}),
        }
    )


def add_annotations(writer: PdfWriter, annotations: list[MarkupObject | NoteObject]) -> None:
    """Add the annotations to their pages as real PDF annotations. Existing annotations are kept."""
    for obj in annotations:
        page = writer.pages[obj.page - 1]
        crop = page.cropbox
        box: Box = (float(crop.left), float(crop.bottom), float(crop.width), float(crop.height))
        rotation = int(page.rotation) % 360
        if isinstance(obj, MarkupObject):
            annotation = _markup_annotation(writer, obj, box, rotation)
        else:
            annotation = _note_annotation(writer, obj, box, rotation)
        writer.add_annotation(page_number=obj.page - 1, annotation=annotation)


def min_annotation_counts(input_path: Path, annotations: list[MarkupObject | NoteObject]) -> dict[int, int]:
    """For each page that gets annotations, how many annotations it should hold afterwards at the least."""
    added = Counter(obj.page for obj in annotations)
    reader = PdfReader(str(input_path))
    result: dict[int, int] = {}
    for page, count in added.items():
        existing = reader.pages[page - 1].get("/Annots")
        result[page] = (len(existing.get_object()) if existing is not None else 0) + count
    return result