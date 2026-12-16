import io
import logging
import re
from pathlib import Path

import pypdfium2 as pdfium
from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError
from app.engines.flatten import _picture_page
from app.engines.render import _PDFIUM_LOCK, render_thumbnail_png

logger = logging.getLogger("docora.repair")
PICTURE_DPI = 150


def _copy_pages(source: Path, output: Path, max_pages: int) -> int:
    """Rebuilds the file by copying every page pypdf can still read. Returns how many pages were copied."""
    try:
        reader = PdfReader(str(source), strict=False)
        if reader.is_encrypted and int(reader.decrypt("")) == 0:
            raise AppError("pdf_encrypted", "This PDF is password-protected. Use Unlock PDF first, then repair it if it still has problems.", 400)
        count = len(reader.pages)
    except AppError:
        raise
    except Exception:
        return 0
    writer = PdfWriter()
    added = 0
    for index in range(min(count, max_pages + 1)):
        if added >= max_pages:
            raise AppError("pdf_too_many_pages", f"This PDF has more than {max_pages} pages, which is the limit.", 400)
        try:
            writer.add_page(reader.pages[index])
            added += 1
        except Exception:
            continue  # an unreadable page is left out
    if added == 0:
        return 0
    with open(output, "wb") as handle:
        writer.write(handle)
    return added


def _write_salvage_copy(source: Path, scratch: Path) -> bool:
    """For a file whose ending is lost: writes a copy with a new trailer that points at the document catalog.

    Anything after the last complete object is cut off first, because a half-written object at the end would swallow
    the new trailer. The catalog is found by searching the raw bytes, so this only works when it isn't inside a
    compressed object stream.
    """
    data = source.read_bytes()
    ends = list(re.finditer(rb"endobj", data))
    if not ends:
        return False
    data = data[: ends[-1].end()] + b"\n"
    marker = re.search(rb"/Type\s*/Catalog\b", data)
    if marker is None:
        return False
    owners = list(re.finditer(rb"(\d+)\s+\d+\s+obj\b", data[: marker.start()]))
    if not owners:
        return False
    root = int(owners[-1].group(1))
    numbers = [int(match.group(1)) for match in re.finditer(rb"(?m)^\s*(\d+)\s+\d+\s+obj\b", data)]
    size = (max(numbers) if numbers else root) + 1
    trailer = f"trailer\n<< /Root {root} 0 R /Size {size} >>\nstartxref\n0\n%%EOF\n".encode("ascii")
    scratch.write_bytes(data + trailer)
    return True


def _rebuild_as_pictures(source: Path, output: Path, max_pages: int) -> int:
    """For files pypdf can't read at all: draws each page that pdfium can read as a picture. Text is lost."""
    writer = PdfWriter()
    with _PDFIUM_LOCK:
        try:
            document = pdfium.PdfDocument(str(source))
        except Exception:
            return 0
        try:
            try:
                document.init_forms()
            except Exception:
                pass
            for index in range(min(len(document), max_pages)):
                try:
                    writer.add_page(PdfReader(io.BytesIO(_picture_page(document, index, PICTURE_DPI))).pages[0])
                except Exception:
                    continue
        finally:
            document.close()
    if not writer.pages:
        return 0
    with open(output, "wb") as handle:
        writer.write(handle)
    return len(writer.pages)


def repair_pdf(source: Path, output: Path, max_pages: int) -> str:
    """Returns "structure" when the pages were copied with their text, or "pictures" when they had to be redrawn."""
    if _copy_pages(source, output, max_pages) > 0:
        return "structure"
    salvage = output.with_name(output.name + ".salvage")
    try:
        if _write_salvage_copy(source, salvage) and _copy_pages(salvage, output, max_pages) > 0:
            return "structure"
        if _rebuild_as_pictures(source, output, max_pages) > 0:
            return "pictures"
        if salvage.exists() and _rebuild_as_pictures(salvage, output, max_pages) > 0:
            return "pictures"
    finally:
        salvage.unlink(missing_ok=True)
    raise AppError(
        "nothing_recoverable",
        "No pages could be recovered from this file. It may be too badly damaged, or not really a PDF.",
        422,
    )


def validate_repair(path: Path) -> int:
    """Checks the repaired file opens cleanly and draws. Returns its page count."""
    try:
        count = len(PdfReader(str(path)).pages)
        if count < 1:
            raise ValueError("no pages")
        render_thumbnail_png(path, 1, 120)
    except Exception as exc:
        logger.error("The repaired PDF failed its check: %s", exc)
        raise AppError("export_invalid", "The repaired PDF didn't pass its check, so it was not saved. Please try again.", 422) from exc
    return count