import html
import re
import zipfile
from pathlib import Path

from app.core.errors import AppError

MAX_PART_BYTES = 1024 * 1024  # read at most this much of any one part of the file


def _read(archive: zipfile.ZipFile, name: str) -> str:
    """One small part of the file as text, or nothing if it is missing or too large to read safely."""
    try:
        info = archive.getinfo(name)
    except KeyError:
        return ""
    if info.file_size > MAX_PART_BYTES:
        return ""
    return archive.read(name).decode("utf-8", errors="replace")


def _tag(xml: str, name: str) -> str:
    match = re.search(rf"<(?:\w+:)?{name}\b[^>]*>(.*?)</(?:\w+:)?{name}>", xml, re.DOTALL)
    return html.unescape(match.group(1)).strip() if match else ""


def _attribute(tag: str, name: str) -> str:
    match = re.search(rf'\b{name}="([^"]*)"', tag)
    return html.unescape(match.group(1)) if match else ""


def _count(names: list[str], pattern: str) -> int:
    return sum(1 for name in names if re.fullmatch(pattern, name))


def _whole(value: str) -> int | None:
    return int(value) if value.isdigit() and int(value) > 0 else None


def office_facts(path: Path, kind: str) -> list[tuple[str, str]]:
    """Facts read from inside an Office file, as (label, value) pairs.

    Counts that come from the file's own structure (slides, sheets, images) are exact. Values the creating
    application recorded (a Word page count) are labelled as recorded, because they can be out of date.
    """
    try:
        with zipfile.ZipFile(path) as archive:
            names = archive.namelist()
            core = _read(archive, "docProps/core.xml")
            app = _read(archive, "docProps/app.xml")
            workbook = _read(archive, "xl/workbook.xml") if kind == "xlsx" else ""
    except (zipfile.BadZipFile, OSError) as exc:
        raise AppError("office_damaged", "This file couldn't be read. It may be damaged.", 422) from exc

    facts: list[tuple[str, str]] = []

    for label, tag in (("Title", "title"), ("Author", "creator"), ("Last saved by", "lastModifiedBy")):
        value = _tag(core, tag)
        if value:
            facts.append((label, value[:200]))
    for label, tag in (("Created", "created"), ("Last saved", "modified")):
        value = _tag(core, tag)
        if value:
            facts.append((label, value[:10]))

    if kind == "docx":
        pages = _whole(_tag(app, "Pages"))
        words = _whole(_tag(app, "Words"))
        if pages:
            facts.append(("Pages (as recorded in the file)", str(pages)))
        if words:
            facts.append(("Words (as recorded in the file)", str(words)))
        images = sum(1 for name in names if name.startswith("word/media/"))
        facts.append(("Embedded images", str(images)))
    elif kind == "xlsx":
        sheets = [
            (_attribute(tag, "name"), _attribute(tag, "state"))
            for tag in re.findall(r"<(?:\w+:)?sheet\b[^>]*>", workbook)
        ]
        facts.append(("Sheets", str(len(sheets))))
        if sheets:
            facts.append(("Sheet names", ", ".join(name for name, _ in sheets)[:300]))
        hidden = [name for name, state in sheets if state in ("hidden", "veryHidden")]
        if hidden:
            facts.append(("Hidden sheets", ", ".join(hidden)[:300]))
    elif kind == "pptx":
        facts.append(("Slides", str(_count(names, r"ppt/slides/slide\d+\.xml"))))
        notes = _count(names, r"ppt/notesSlides/notesSlide\d+\.xml")
        if notes:
            facts.append(("Slides with speaker notes", str(notes)))
        media = sum(1 for name in names if name.startswith("ppt/media/"))
        facts.append(("Embedded images and media", str(media)))

    return facts