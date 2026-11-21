import logging
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError

logger = logging.getLogger("docora.assemble")


def assemble_pdf(sources: dict[str, Path], items: list[tuple[str, int, int]], output: Path) -> int:
    """Build a PDF from an ordered list of (file id, page number, extra clockwise rotation).

    The same page can appear more than once. Each copy is independent, so rotating one leaves the others alone.
    Returns the number of pages written.
    """
    try:
        readers = {file_id: PdfReader(str(path)) for file_id, path in sources.items()}
        writer = PdfWriter()
        for file_id, page_number, rotation in items:
            page = writer.add_page(readers[file_id].pages[page_number - 1])
            if rotation:
                page.rotate(rotation)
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