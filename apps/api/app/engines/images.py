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

PDF_DPI = 150.0
PAGE_PX = {"a4": (1240, 1754), "letter": (1275, 1650)}  # portrait sizes in pixels at 150 DPI
MARGIN_PX = {"none": 0, "small": 38, "medium": 75, "large": 150}  # 0, 0.25, 0.5 and 1 inch
ROTATIONS = {
    90: Image.Transpose.ROTATE_270,  # clockwise quarter turns
    180: Image.Transpose.ROTATE_180,
    270: Image.Transpose.ROTATE_90,
}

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


def _layout_page(image: Image.Image, page_size: str, orientation: str, margin: str) -> Image.Image:
    """Place an image on its page. "image" makes the page the size of the image plus its margin."""
    pad = MARGIN_PX[margin]
    white = (255, 255, 255)

    if page_size == "image":
        if pad == 0:
            return image
        page = Image.new("RGB", (image.width + 2 * pad, image.height + 2 * pad), white)
        page.paste(image, (pad, pad))
        return page

    portrait_width, portrait_height = PAGE_PX[page_size]
    landscape = image.width > image.height if orientation == "auto" else orientation == "landscape"
    page_width, page_height = (portrait_height, portrait_width) if landscape else (portrait_width, portrait_height)

    box_width, box_height = page_width - 2 * pad, page_height - 2 * pad
    scale = min(box_width / image.width, box_height / image.height, 1.0)  # shrink to fit, never enlarge
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    if size != image.size:
        image = image.resize(size, Image.Resampling.LANCZOS)

    page = Image.new("RGB", (page_width, page_height), white)
    page.paste(image, ((page_width - size[0]) // 2, (page_height - size[1]) // 2))
    return page


def images_to_pdf(
    inputs: list[Path],
    output: Path,
    page_size: str = "image",
    orientation: str = "auto",
    margin: str = "none",
    rotations: list[int] | None = None,
) -> int:
    """Combine images into one PDF, one image per page. Returns the page count."""
    _check_total_pixels(inputs)
    angles = rotations or [0] * len(inputs)
    try:
        pages = []
        for path, angle in zip(inputs, angles):
            image = _open(path, keep_alpha=False)
            if angle:
                image = image.transpose(ROTATIONS[angle])
            pages.append(_layout_page(image, page_size, orientation, margin))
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