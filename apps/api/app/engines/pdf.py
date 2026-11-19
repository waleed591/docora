import io
import logging
import zipfile
from pathlib import Path

from PIL import Image
from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError

logger = logging.getLogger("docora.pdf")

# JPEG quality and the longest image side (in pixels) allowed at each level.
COMPRESSION_LEVELS = {"low": 85, "recommended": 65, "strong": 40}
MAX_IMAGE_SIDE = {"low": 2400, "recommended": 1600, "strong": 1200}
MAX_IMAGE_PIXELS = 40_000_000  # skip huge images instead of decoding them into memory


def inspect_pdf(path: Path, max_pages: int) -> int:
    """Open a PDF to confirm it is valid and usable. Returns its page count."""
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            raise AppError(
                "pdf_encrypted",
                "This PDF is password-protected. Unlock it first, then try again.",
                400,
            )
        pages = len(reader.pages)
    except AppError:
        raise
    except Exception as exc:
        raise AppError("pdf_damaged", "This PDF appears to be damaged or isn't a valid PDF.", 400) from exc

    if pages == 0:
        raise AppError("pdf_empty", "This PDF has no pages.", 400)
    if pages > max_pages:
        raise AppError("pdf_too_many_pages", f"This PDF has {pages} pages. The limit is {max_pages}.", 400)
    return pages


def merge_pdfs(inputs: list[Path], output: Path) -> int:
    """Merge PDFs in the given order. Returns the total page count."""
    writer = PdfWriter()
    try:
        for path in inputs:
            writer.append(PdfReader(str(path)))
        with open(output, "wb") as handle:
            writer.write(handle)
    except Exception as exc:
        raise AppError(
            "merge_failed",
            "These files couldn't be merged. One of them may be damaged.",
            422,
        ) from exc
    return len(writer.pages)


def parse_ranges(spec: str, total_pages: int, max_parts: int = 100) -> list[tuple[int, int]]:
    """Parse text like '1-3, 5, 8-10' into inclusive (start, end) page ranges."""
    parts = [p.strip() for p in spec.split(",") if p.strip()]
    if not parts:
        raise AppError("invalid_range", "Enter at least one page or range, for example 1-3, 5.", 400)
    if len(parts) > max_parts:
        raise AppError("invalid_range", f"Please use at most {max_parts} ranges.", 400)

    ranges: list[tuple[int, int]] = []
    for part in parts:
        pieces = [x.strip() for x in part.split("-")]
        try:
            if len(pieces) == 1:
                start = end = int(pieces[0])
            elif len(pieces) == 2:
                start, end = int(pieces[0]), int(pieces[1])
            else:
                raise ValueError
        except ValueError:
            raise AppError("invalid_range", f"\u201c{part}\u201d isn't a valid page or range.", 400) from None

        if end < start:
            raise AppError("invalid_range", f"\u201c{part}\u201d goes backwards. Put the lower page first.", 400)
        if start < 1 or end > total_pages:
            raise AppError(
                "invalid_range",
                f"\u201c{part}\u201d is outside this document, which has {total_pages} pages.",
                400,
            )
        ranges.append((start, end))
    return ranges


def split_pdf(input_path: Path, ranges: list[tuple[int, int]], output_path: Path) -> tuple[str, int]:
    """Write each range as its own PDF.

    One range produces a PDF; several are bundled into a ZIP.
    Returns (kind, number_of_parts).
    """
    try:
        reader = PdfReader(str(input_path))
        parts: list[tuple[str, bytes]] = []
        for index, (start, end) in enumerate(ranges, start=1):
            writer = PdfWriter()
            for number in range(start - 1, end):
                writer.add_page(reader.pages[number])
            buffer = io.BytesIO()
            writer.write(buffer)
            label = f"page-{start}" if start == end else f"pages-{start}-{end}"
            parts.append((f"part-{index}_{label}.pdf", buffer.getvalue()))

        if len(parts) == 1:
            output_path.write_bytes(parts[0][1])
            return "pdf", 1

        with zipfile.ZipFile(output_path, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, data in parts:
                archive.writestr(name, data)
        return "zip", len(parts)
    except AppError:
        raise
    except Exception as exc:
        raise AppError("split_failed", "This file couldn't be split. It may be damaged.", 422) from exc


def _recompress_image(image, quality: int, max_side: int) -> None:
    """Downscale and recompress one embedded image, only if that makes it smaller."""
    ref = getattr(image, "indirect_reference", None)
    if ref is None:
        return  # inline images can't be replaced safely
    meta = ref.get_object()
    if "/SMask" in meta or "/Mask" in meta:
        return  # replacing would drop transparency
    if int(meta.get("/Width", 0)) * int(meta.get("/Height", 0)) > MAX_IMAGE_PIXELS:
        return

    pil = image.image
    if pil.mode not in ("RGB", "L"):
        return  # CMYK, palette and transparent images are left untouched

    longest = max(pil.size)
    if longest > max_side:
        scale = max_side / longest
        new_size = (max(1, round(pil.width * scale)), max(1, round(pil.height * scale)))
        pil = pil.resize(new_size, Image.Resampling.LANCZOS)

    original_size = len(getattr(meta, "_data", b"") or b"")
    candidate = io.BytesIO()
    pil.save(candidate, "JPEG", quality=quality, optimize=True)
    if original_size and candidate.tell() >= original_size * 0.95:
        return  # no real saving, so keep the original

    image.replace(pil, quality=quality)


def compress_pdf(input_path: Path, output_path: Path, level: str) -> int:
    """Downscale and recompress images and tidy the structure. Returns the output size in bytes."""
    quality = COMPRESSION_LEVELS[level]
    max_side = MAX_IMAGE_SIDE[level]
    try:
        writer = PdfWriter(clone_from=str(input_path))
        for page in writer.pages:
            try:
                page.compress_content_streams()
            except Exception:
                pass  # leave this page's content as it is
            for image in page.images:
                try:
                    _recompress_image(image, quality, max_side)
                except Exception:
                    logger.warning("Skipped an image during compression", exc_info=True)
        writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
        with open(output_path, "wb") as handle:
            writer.write(handle)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("compress_pdf failed")
        raise AppError("compress_failed", "This PDF couldn't be compressed. It may be damaged.", 422) from exc
    return output_path.stat().st_size