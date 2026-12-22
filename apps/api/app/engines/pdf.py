import io
import logging
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image
from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError

logger = logging.getLogger("docora.pdf")

COMPRESSION_LEVELS = {"low": 85, "recommended": 65, "strong": 40}
MAX_IMAGE_SIDE = {"low": 2400, "recommended": 1600, "strong": 1200}

MAX_IMAGE_PIXELS = 40_000_000
MIN_IMAGE_BYTES = 10_000
MAX_IMAGES_PER_DOC = 1000
MAX_WORKERS = 4
REPLACE_THRESHOLD = 0.92  # only replace if new bytes < 92% of original


# ============================================================================
# inspect / merge / split — unchanged
# ============================================================================

def inspect_pdf(path: Path, max_pages: int) -> int:
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            raise AppError("pdf_encrypted", "This PDF is password-protected. Unlock it first, then try again.", 400)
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
    writer = PdfWriter()
    try:
        for path in inputs:
            writer.append(PdfReader(str(path)))
        with open(output, "wb") as handle:
            writer.write(handle)
    except Exception as exc:
        raise AppError("merge_failed", "These files couldn't be merged. One of them may be damaged.", 422) from exc
    return len(writer.pages)


def parse_ranges(spec: str, total_pages: int, max_parts: int = 100) -> list[tuple[int, int]]:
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
            raise AppError("invalid_range", f"\u201c{part}\u201d is outside this document, which has {total_pages} pages.", 400)
        ranges.append((start, end))
    return ranges


def split_pdf(input_path: Path, ranges: list[tuple[int, int]], output_path: Path) -> tuple[str, int]:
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


# ============================================================================
# Compression — PyMuPDF, smask via xref_get_key, no double-compress
# ============================================================================

def _flatten_alpha(pil: Image.Image) -> Image.Image | None:
    try:
        if pil.mode in ("RGB", "L"):
            return pil
        if pil.mode == "1":
            return pil.convert("L")
        if pil.mode == "CMYK":
            return None  # don't naively convert CMYK — colours would shift
        if pil.mode == "P":
            if "transparency" in pil.info:
                pil = pil.convert("RGBA")
            else:
                return pil.convert("RGB")
        if pil.mode in ("RGBA", "LA", "PA"):
            rgba = pil.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.getchannel("A"))
            return bg
        return pil.convert("RGB")
    except Exception:
        return None


def _downscale(pil: Image.Image, max_side: int) -> Image.Image:
    longest = max(pil.size)
    if longest <= max_side:
        return pil
    scale = max_side / longest
    return pil.resize(
        (max(1, round(pil.width * scale)), max(1, round(pil.height * scale))),
        Image.Resampling.LANCZOS,
    )


def _compress_image_worker(args):
    """Returns (xref, jpeg_bytes, w, h, colorspace_name) or None."""
    xref, raw, quality, max_side = args
    try:
        if len(raw) < MIN_IMAGE_BYTES:
            return None

        # Trust PIL, not PDF metadata — decode and see what it actually is
        try:
            pil = Image.open(io.BytesIO(raw))
        except Exception:
            return None  # not decodable → skip (rare filters, exotic formats)

        if pil.width * pil.height > MAX_IMAGE_PIXELS:
            return None

        pil = _flatten_alpha(pil)
        if pil is None:
            return None

        pil = _downscale(pil, max_side)

        buf = io.BytesIO()
        if pil.mode == "L":
            pil.save(buf, "JPEG", quality=quality, optimize=True, progressive=True)
        else:
            pil.save(buf, "JPEG", quality=quality, optimize=True, progressive=True, subsampling=2)
        new_bytes = buf.getvalue()

        if len(new_bytes) >= len(raw) * REPLACE_THRESHOLD:
            return None  # not enough savings

        colorspace = "/DeviceGray" if pil.mode == "L" else "/DeviceRGB"
        return xref, new_bytes, pil.width, pil.height, colorspace
    except Exception:
        logger.debug("skip image xref=%d", xref, exc_info=True)
        return None


def _verify_text_preserved(source: Path, output: Path) -> None:
    """Refuse the output if any page's text layer changed."""
    try:
        src_doc = fitz.open(str(source))
        out_doc = fitz.open(str(output))
        try:
            if len(src_doc) != len(out_doc):
                raise ValueError(f"page count changed: {len(src_doc)} -> {len(out_doc)}")
            for i in range(len(src_doc)):
                src_text = "".join(src_doc[i].get_text().split())
                out_text = "".join(out_doc[i].get_text().split())
                if src_text != out_text:
                    raise ValueError(f"page {i + 1}: text layer changed")
        finally:
            src_doc.close()
            out_doc.close()
    except Exception as exc:
        logger.error("Post-compression verification failed: %s", exc)
        raise AppError(
            "compress_failed",
            "The compressed PDF didn't pass its integrity check, so it was not saved. Please try again.",
            422,
        ) from exc


def compress_pdf(input_path: Path, output_path: Path, level: str) -> int:
    if level not in COMPRESSION_LEVELS:
        raise AppError("invalid_level", f"Unknown compression level: {level}", 400)
    quality = COMPRESSION_LEVELS[level]
    max_side = MAX_IMAGE_SIDE[level]

    try:
        doc = fitz.open(str(input_path))
        try:
            # ── 1. Find images with /SMask using xref_get_key (definitive) ─
            #    Skip both the parent and its smask — both must stay intact
            #    or transparency would break.
            skip_xrefs: set[int] = set()
            for page in doc:
                for img in page.get_images(full=True):
                    xref = img[0]
                    try:
                        smask_type, smask_val = doc.xref_get_key(xref, "SMask")
                        if smask_type == "xref" and smask_val:
                            skip_xrefs.add(xref)
                            try:
                                smask_xref = int(smask_val.split()[0])
                                skip_xrefs.add(smask_xref)
                            except (ValueError, IndexError):
                                pass
                    except Exception:
                        pass

            # ── 2. Build job list ────────────────────────────────────────
            jobs: list[tuple[int, bytes, int, int]] = []
            seen: set[int] = set()
            for page in doc:
                if len(jobs) >= MAX_IMAGES_PER_DOC:
                    break
                for img in page.get_images(full=True):
                    xref = img[0]
                    if xref in seen or xref in skip_xrefs:
                        continue
                    seen.add(xref)

                    try:
                        if doc.xref_get_key(xref, "ImageMask")[1] == "true":
                            continue
                        if doc.xref_get_key(xref, "Decode")[0] != "null":
                            continue
                        if doc.xref_get_key(xref, "Mask")[0] != "null":
                            continue
                    except Exception:
                        continue

                    try:
                        base = doc.extract_image(xref)
                    except Exception:
                        continue
                    if not base:
                        continue

                    raw = base.get("image")
                    if not raw or len(raw) < MIN_IMAGE_BYTES:
                        continue

                    jobs.append((xref, raw, quality, max_side))

            logger.info("compress_pdf: level=%s, jobs=%d, skipped=%d",
                        level, len(jobs), len(skip_xrefs))

            # ── 3. Process in parallel ────────────────────────────────────
            replaced = 0
            if jobs:
                with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
                    for result in pool.map(_compress_image_worker, jobs):
                        if result is None:
                            continue
                        xref, new_bytes, new_w, new_h, colorspace = result
                        try:
                            # compress=False is CRITICAL — otherwise fitz
                            # zlib-compresses our JPEG bytes and we end up
                            # labelling them /DCTDecode → corrupt image.
                            doc.update_stream(xref, new_bytes, compress=False)
                            doc.xref_set_key(xref, "Filter", "/DCTDecode")
                            if doc.xref_get_key(xref, "Filter")[1] != "/DCTDecode":
                                raise ValueError("Filter not set to /DCTDecode")
                            doc.xref_set_key(xref, "ColorSpace", colorspace)
                            doc.xref_set_key(xref, "Width", str(new_w))
                            doc.xref_set_key(xref, "Height", str(new_h))
                            doc.xref_set_key(xref, "BitsPerComponent", "8")
                            doc.xref_set_key(xref, "Decode", "null")
                            doc.xref_set_key(xref, "DecodeParms", "null")
                            replaced += 1
                        except Exception:
                            logger.warning("could not update image xref=%d", xref, exc_info=True)

            logger.info("compress_pdf: replaced=%d images", replaced)

            # ── 4. Save ──────────────────────────────────────────────────
            doc.save(str(output_path), garbage=4, deflate=True, incremental=False)
        finally:
            doc.close()

        # ── 5. Verify text layer unchanged ───────────────────────────
        _verify_text_preserved(input_path, output_path)

    except AppError:
        raise
    except Exception as exc:
        logger.exception("compress_pdf failed")
        raise AppError("compress_failed", "This PDF couldn't be compressed. It may be damaged.", 422) from exc
    return output_path.stat().st_size