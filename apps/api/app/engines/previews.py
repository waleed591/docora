import tempfile
from pathlib import Path
from typing import Callable

from app.engines.pdf_edit import select_pages
from app.engines.render import render_thumbnail_png


def preview_page_png(
    source: Path, page_number: int, apply: Callable[[Path, Path], None], longest_side: int = 640
) -> bytes:
    """Run a real edit on one page of a PDF and return that page as a PNG.

    The edit is the same function that produces the real file, so the preview cannot disagree with the result.
    """
    with tempfile.TemporaryDirectory(prefix="docora-preview-") as tmp:
        directory = Path(tmp)
        single = directory / "page.pdf"
        edited = directory / "edited.pdf"
        select_pages(source, single, [page_number])
        apply(single, edited)
        return render_thumbnail_png(edited, 1, longest_side)