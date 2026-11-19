import io
import zipfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError
import logging

logger = logging.getLogger("docora.pdf")

COMPRESSION_LEVELS = {"low": 85, "recommended": 65, "strong": 40}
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


def compress_pdf(input_path: Path, output_path: Path, level: str) -> int:
    """Recompress images and tidy the file structure. Returns the output size in bytes."""
    quality = COMPRESSION_LEVELS[level]
    try:
        writer = PdfWriter(clone_from=str(input_path))
        for page in writer.pages:
            try:
                page.compress_content_streams()
            except Exception:
                pass  # leave this page's content as it is
            for image in page.images:
                try:
                    ref = getattr(image, "indirect_reference", None)
                    if ref is not None:
                        meta = ref.get_object()
                        pixels = int(meta.get("/Width", 0)) * int(meta.get("/Height", 0))
                        if pixels > MAX_IMAGE_PIXELS:
                            continue
                    pil = image.image
                    if pil.mode not in ("RGB", "L"):
                        continue  # CMYK, palette and transparent images are left untouched
                    image.replace(pil, quality=quality)
                except Exception:
                    continue  # never fail the whole file over one awkward image
        writer.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
        with open(output_path, "wb") as handle:
            writer.write(handle)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("compress_pdf failed")
        raise AppError("compress_failed", "This PDF couldn't be compressed. It may be damaged.", 422) from exc
    return output_path.stat().st_size