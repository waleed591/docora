import io
import logging
import threading
import zipfile
from pathlib import Path

import pypdfium2 as pdfium

from app.core.errors import AppError

logger = logging.getLogger("docora.render")

MAX_RENDER_PIXELS = 40_000_000
_PDFIUM_LOCK = threading.Lock()  # pdfium is not thread-safe, so renders run one at a time


def _render_page(document, index: int, dpi: int, fmt: str) -> bytes:
    page = document[index]
    try:
        width, height = page.get_size()  # in points (1/72 inch)
        scale = dpi / 72
        pixels = (width * scale) * (height * scale)
        if pixels > MAX_RENDER_PIXELS:
            scale *= (MAX_RENDER_PIXELS / pixels) ** 0.5
        image = page.render(scale=scale).to_pil().convert("RGB")
    finally:
        page.close()

    buffer = io.BytesIO()
    if fmt == "jpg":
        image.save(buffer, "JPEG", quality=90, optimize=True)
    else:
        image.save(buffer, "PNG")
    return buffer.getvalue()


def pdf_to_images(
    input_path: Path, pages: list[int], fmt: str, dpi: int, output: Path, stem: str
) -> tuple[str, str]:
    """Render the given 1-based pages as images.

    One page gives an image file; several are bundled into a ZIP.
    Returns (kind, filename).
    """
    kind = "jpeg" if fmt == "jpg" else "png"
    extension = ".jpg" if fmt == "jpg" else ".png"
    names = [f"{stem}-page-{number}{extension}" for number in pages]

    try:
        with _PDFIUM_LOCK:
            document = pdfium.PdfDocument(str(input_path))
            try:
                if len(pages) == 1:
                    output.write_bytes(_render_page(document, pages[0] - 1, dpi, fmt))
                else:
                    with zipfile.ZipFile(output, "w", zipfile.ZIP_STORED) as archive:
                        for number, name in zip(pages, names):
                            archive.writestr(name, _render_page(document, number - 1, dpi, fmt))
            finally:
                document.close()
    except AppError:
        raise
    except Exception as exc:
        logger.exception("pdf_to_images failed")
        raise AppError("render_failed", "This PDF couldn't be converted to images. It may be damaged.", 422) from exc

    if len(pages) == 1:
        return kind, names[0]
    return "zip", f"{stem}-images.zip"


def render_pages_to_pngs(input_path: Path, pages: list[int], dpi: int, out_dir: Path) -> list[Path]:
    """Render the given 1-based pages to PNG files in out_dir, tagged with their true resolution."""
    paths: list[Path] = []
    try:
        with _PDFIUM_LOCK:
            document = pdfium.PdfDocument(str(input_path))
            try:
                for number in pages:
                    page = document[number - 1]
                    try:
                        width, height = page.get_size()
                        scale = dpi / 72
                        pixels = (width * scale) * (height * scale)
                        if pixels > MAX_RENDER_PIXELS:
                            scale *= (MAX_RENDER_PIXELS / pixels) ** 0.5
                        image = page.render(scale=scale).to_pil().convert("RGB")
                    finally:
                        page.close()
                    effective_dpi = max(1, round(72 * scale))
                    path = out_dir / f"page-{number}.png"
                    image.save(path, "PNG", dpi=(effective_dpi, effective_dpi))
                    paths.append(path)
            finally:
                document.close()
    except AppError:
        raise
    except Exception as exc:
        logger.exception("render_pages_to_pngs failed")
        raise AppError("render_failed", "This PDF couldn't be read. It may be damaged.", 422) from exc
    return paths