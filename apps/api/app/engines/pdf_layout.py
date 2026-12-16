import statistics
from collections import Counter
from dataclasses import dataclass
from typing import Any

BBox = tuple[float, float, float, float]  # x0, top, x1, bottom in points from the top-left of the page
TEXT_SETTINGS = {"vertical_strategy": "text", "horizontal_strategy": "text"}


@dataclass
class Line:
    text: str
    x0: float
    top: float
    x1: float
    bottom: float
    size: float
    bold: bool
    italic: bool


@dataclass
class Block:
    text: str
    x0: float
    top: float
    x1: float
    bottom: float
    size: float
    bold: bool
    italic: bool
    lines: int
    heading: int = 0  # 0 for body text, 1 to 3 for heading levels


def inside(box: BBox, x: float, y: float) -> bool:
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def _style(chars: list[dict[str, Any]]) -> tuple[float, bool, bool]:
    visible = [c for c in chars if str(c.get("text", "")).strip()]
    if not visible:
        return 0.0, False, False
    size = statistics.median(float(c.get("size") or 0.0) for c in visible)
    names = [str(c.get("fontname", "")).lower() for c in visible]
    bold = sum(any(word in n for word in ("bold", "black", "heavy")) for n in names) > 0.6 * len(names)
    italic = sum(any(word in n for word in ("italic", "oblique")) for n in names) > 0.6 * len(names)
    return size, bold, italic


def read_lines(page: Any) -> list[Line]:
    """The text lines of a pdfplumber page, with their position, font size and style."""
    lines: list[Line] = []
    for item in page.extract_text_lines(return_chars=True, strip=True):
        text = " ".join(str(item.get("text", "")).split())
        if not text:
            continue
        size, bold, italic = _style(item.get("chars") or [])
        top, bottom = float(item["top"]), float(item["bottom"])
        lines.append(Line(text, float(item["x0"]), top, float(item["x1"]), bottom, size or (bottom - top), bold, italic))
    return lines


def join_lines(texts: list[str]) -> str:
    """Joins lines into one paragraph, mending a word that was split with a hyphen at the end of a line."""
    out = ""
    for text in texts:
        if not out:
            out = text
        elif out.endswith("-") and text[:1].islower():
            out = out[:-1] + text
        else:
            out += " " + text
    return out


def _make_block(group: list[Line]) -> Block:
    return Block(
        text=join_lines([line.text for line in group]),
        x0=min(line.x0 for line in group),
        top=group[0].top,
        x1=max(line.x1 for line in group),
        bottom=group[-1].bottom,
        size=statistics.median(line.size for line in group),
        bold=all(line.bold for line in group),
        italic=all(line.italic for line in group),
        lines=len(group),
    )


def group_blocks(lines: list[Line]) -> list[Block]:
    """Lines that follow each other closely, at the same size and alignment, become one paragraph."""
    blocks: list[Block] = []
    group: list[Line] = []
    for line in sorted(lines, key=lambda item: (item.top, item.x0)):
        if group:
            previous = group[-1]
            size = max(previous.size, line.size)
            same_size = abs(line.size - previous.size) <= 0.15 * previous.size
            close = line.top - previous.bottom <= 0.6 * size
            aligned = abs(line.x0 - group[0].x0) <= 3 * size
            if not (same_size and close and aligned):
                blocks.append(_make_block(group))
                group = []
        group.append(line)
    if group:
        blocks.append(_make_block(group))
    return blocks


def body_size(blocks: list[Block]) -> float:
    """The font size most of the text is set in."""
    weight: Counter[float] = Counter()
    for block in blocks:
        weight[round(block.size * 2) / 2] += len(block.text)
    return weight.most_common(1)[0][0] if weight else 11.0


def mark_headings(blocks: list[Block], body: float) -> None:
    """Short blocks set clearly larger than the body text are headings."""
    for block in blocks:
        ratio = block.size / body if body else 1.0
        if block.lines <= 3 and len(block.text) <= 200 and ratio >= 1.15:
            block.heading = 1 if ratio >= 1.7 else 2 if ratio >= 1.35 else 3


def read_tables(page: Any, text_strategy: bool = False) -> list[tuple[BBox, list[list[str]]]]:
    """Tables on a page. By default only ruled tables. With text_strategy, also tables laid out by alignment (noisy)."""
    tables = page.find_tables(TEXT_SETTINGS) if text_strategy else page.find_tables()
    minimum_rows = 3 if text_strategy else 2
    found: list[tuple[BBox, list[list[str]]]] = []
    for table in tables:
        rows = [[" ".join(str(cell or "").split()) for cell in row] for row in table.extract()]
        columns = max((len(row) for row in rows), default=0)
        if len(rows) >= minimum_rows and columns >= 2 and any(any(row) for row in rows):
            x0, top, x1, bottom = (float(value) for value in table.bbox)
            found.append(((x0, top, x1, bottom), rows))
    return found


def read_image_boxes(page: Any, limit: int = 30) -> list[BBox]:
    """Pictures on a page that are big enough to matter. A picture covering most of the page is a background or a scan."""
    area = float(page.width) * float(page.height)
    boxes: list[BBox] = []
    for image in page.images:
        x0, top, x1, bottom = (float(image[key]) for key in ("x0", "top", "x1", "bottom"))
        width, height = x1 - x0, bottom - top
        if width < 40 or height < 40 or width * height > 0.8 * area:
            continue
        boxes.append((x0, top, x1, bottom))
    return boxes[:limit]