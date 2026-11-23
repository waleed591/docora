import logging
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError

logger = logging.getLogger("docora.assemble")

BLANK_SIZES = {"a4": (595.0, 842.0), "letter": (612.0, 792.0)}


@dataclass(frozen=True)
class AssembleItem:
    """One output page: a page of an uploaded PDF, or a blank page."""

    file_id: str | None = None
    page: int | None = None
    rotation: int = 0
    blank: str | None = None  # "match", "a4" or "letter"


def _displayed_size(page, extra_rotation: int) -> tuple[float, float]:
    """The size of a page as a reader sees it, after its own rotation and any extra rotation."""
    box = page.cropbox
    width, height = float(box.width), float(box.height)
    if (page.rotation + extra_rotation) % 180 == 90:
        width, height = height, width
    return width, height


def assemble_pdf(sources: dict[str, Path], items: list[AssembleItem], output: Path) -> int:
    """Build a PDF from an ordered list of pages and blank pages. Returns the number of pages written.

    The same page can appear more than once, and each copy is independent. A blank page marked "match" takes the
    size of the nearest real page before it (or after it, if it comes first).
    """
    try:
        readers = {file_id: PdfReader(str(path)) for file_id, path in sources.items()}

        sizes: list[tuple[float, float] | None] = []
        for item in items:
            if item.blank is None:
                page = readers[item.file_id].pages[item.page - 1]
                sizes.append(_displayed_size(page, item.rotation))
            else:
                sizes.append(None)

        def matching_size(index: int) -> tuple[float, float]:
            for earlier in range(index - 1, -1, -1):
                known = sizes[earlier]
                if known is not None:
                    return known
            for later in range(index + 1, len(sizes)):
                known = sizes[later]
                if known is not None:
                    return known
            return BLANK_SIZES["a4"]

        writer = PdfWriter()
        for index, item in enumerate(items):
            if item.blank is None:
                page = writer.add_page(readers[item.file_id].pages[item.page - 1])
                if item.rotation:
                    page.rotate(item.rotation)
            else:
                width, height = matching_size(index) if item.blank == "match" else BLANK_SIZES[item.blank]
                writer.add_blank_page(width=width, height=height)

        with open(output, "wb") as handle:
            writer.write(handle)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("assemble_pdf failed")
        raise AppError(
            "assemble_failed",
            "These pages couldn't be put together. One of the files may be damaged.",
            422,
        ) from exc
    return len(items)