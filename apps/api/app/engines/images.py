import io
import logging
import zipfile
from pathlib import Path

from PIL import Image, ImageOps

from app.core.errors import AppError

logger = logging.getLogger("docora.images")

MAX_IMAGE_PIXELS = 50_000_000  # per image
MAX_TOTAL_PIXELS = 80_000_000  # per job
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS  # Pillow raises DecompressionBombError at 2x this

A4_PORTRAIT = (1240, 1754)  # A4 at 150 DPI
A4_MARGIN = 60
PDF_DPI = 150.0

EXTENSIONS = {"jpeg": ".jpg", "png": ".png", "webp": ".webp"}
PILLOW_FORMATS = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}


def unique_name(stem: str, extension: str, used: set[str]) -> str:
    """Return a filename that hasn't been used yet, adding -2, -3 and so on if needed."""
    candidate = f"{stem}{extension}"
    number = 2
    while candidate.lower() in used:
        candidate = f"{stem}-{number}{extension}"
        number += 1
    used.add(candidate.lower())
    return candidate


def inspect_image(path: Path) -> tuple[int, int]:
    """Confirm an upload is a real, reasonably sized image. Returns (width, height)."""
    try:
        with Image.open(path) as image:
            width, height = image.size
            if width * height > MAX_IMAGE_PIXELS:
                raise AppError(
                    "image_too_large",
                    f"This image is larger than {MAX_IMAGE_PIXELS // 1_000_000} megapixels.",
                    400,
                )
            image.verify()
    except AppError:
        raise
    except Image.DecompressionBombError as exc:
        raise AppError("image_too_large", "This image is too large to process.", 400) from exc
    except Exception as exc:
        raise AppError("image_damaged", "This image appears to be damaged or isn't a valid image.", 400) from exc
    return width, height


def _check_total_pixels(paths: list[Path]) -> None:
    total = 0
    try:
        for path in paths:
            with Image.open(path) as image:
                total += image.size[0] * image.size[1]
    except Exception as exc:
        raise AppError("image_damaged", "One of these images couldn't be read.", 400) from exc
    if total > MAX_TOTAL_PIXELS:
        raise AppError(
            "images_too_large",
            "These images are too large to process together. Try fewer or smaller images.",
            400,
        )


def _open(path: Path, keep_alpha: bool) -> Image.Image:
    """Open an image with its EXIF rotation applied. Transparency is kept or flattened onto white."""
    with Image.open(path) as source:
        image = ImageOps.exif_transpose(source)
        image.load()

    has_alpha = image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info)
    if has_alpha and keep_alpha:
        return image.convert("RGBA")
    if has_alpha:
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.getchannel("A"))
        return background
    return image.convert("RGB")


def _fit_a4(image: Image.Image) -> Image.Image:
    width, height = image.size
    page = A4_PORTRAIT if height >= width else (A4_PORTRAIT[1], A4_PORTRAIT[0])
    box = (page[0] - 2 * A4_MARGIN, page[1] - 2 * A4_MARGIN)
    scale = min(box[0] / width, box[1] / height, 1.0)  # shrink to fit, never enlarge
    new_size = (max(1, round(width * scale)), max(1, round(height * scale)))
    if new_size != image.size:
        image = image.resize(new_size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", page, (255, 255, 255))
    canvas.paste(image, ((page[0] - new_size[0]) // 2, (page[1] - new_size[1]) // 2))
    return canvas


def images_to_pdf(inputs: list[Path], output: Path, page_size: str) -> int:
    """Combine images into one PDF, one image per page. Returns the page count."""
    _check_total_pixels(inputs)
    try:
        pages = []
        for path in inputs:
            image = _open(path, keep_alpha=False)
            pages.append(_fit_a4(image) if page_size == "a4" else image)
        pages[0].save(output, "PDF", save_all=True, append_images=pages[1:], resolution=PDF_DPI)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("images_to_pdf failed")
        raise AppError("pdf_creation_failed", "These images couldn't be turned into a PDF.", 422) from exc
    return len(pages)


def convert_images(
    items: list[tuple[Path, str]], target: str, quality: int, output: Path
) -> tuple[str, str]:
    """Convert images to the target format.

    One image gives an image file; several are bundled into a ZIP.
    Returns (kind, filename).
    """
    _check_total_pixels([path for path, _ in items])
    try:
        used: set[str] = set()
        results: list[tuple[str, bytes]] = []
        for path, original_name in items:
            image = _open(path, keep_alpha=(target != "jpeg"))
            options: dict = {}
            if target == "jpeg":
                options = {"quality": quality, "optimize": True}
            elif target == "webp":
                options = {"quality": quality}
            buffer = io.BytesIO()
            image.save(buffer, PILLOW_FORMATS[target], **options)
            name = unique_name(Path(original_name).stem or "image", EXTENSIONS[target], used)
            results.append((name, buffer.getvalue()))

        if len(results) == 1:
            output.write_bytes(results[0][1])
            return target, results[0][0]

        with zipfile.ZipFile(output, "w", zipfile.ZIP_STORED) as archive:
            for name, data in results:
                archive.writestr(name, data)
        return "zip", "converted-images.zip"
    except AppError:
        raise
    except Exception as exc:
        logger.exception("convert_images failed")
        raise AppError("conversion_failed", "These images couldn't be converted.", 422) from exc