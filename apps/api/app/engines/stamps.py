import shutil
import tempfile
from dataclasses import dataclass
from pathlib import Path

from app.engines.pdf_edit import add_page_numbers, add_watermark


@dataclass(frozen=True)
class WatermarkSpec:
    text: str
    layout: str
    size: str
    color: str
    opacity: int


@dataclass(frozen=True)
class NumbersSpec:
    position: str
    format: str
    start: int
    skip_first: bool


def stamp_pdf(source: Path, output: Path, watermark: WatermarkSpec | None, numbers: NumbersSpec | None) -> None:
    """Writes a copy of the PDF with a watermark and/or page numbers on every page.

    This uses the same functions as the Watermark and Page numbers tools, so the result matches their previews.
    """
    with tempfile.TemporaryDirectory(prefix="docora-stamp-", ignore_cleanup_errors=True) as scratch:
        current = source
        if watermark is not None:
            staged = Path(scratch) / "watermarked.pdf"
            add_watermark(current, staged, watermark.text, watermark.layout, watermark.size, watermark.color, watermark.opacity)
            current = staged
        if numbers is not None:
            staged = Path(scratch) / "numbered.pdf"
            add_page_numbers(current, staged, numbers.position, numbers.format, numbers.start, numbers.skip_first)
            current = staged
        shutil.copyfile(current, output)