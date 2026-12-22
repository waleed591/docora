import io
import logging
import zipfile
from pathlib import Path

from PIL import Image

from app.core.errors import AppError
from app.engines.images import (
    EXTENSIONS,
    MAX_IMAGE_PIXELS,
    MAX_TOTAL_PIXELS,
    _check_total_pixels,
    _open,
    unique_name,
)

logger = logging.getLogger("docora.image_edit")

# Each level: JPEG/WebP quality, and the longest side in pixels to downscale to.
LEVELS = {
    "low": {"quality": 85, "max_side": 2400},
    "recommended": {"quality": 72, "max_side": 1600},
    "strong": {"quality": 55, "max_side": 1200},
}
OUTPUT_QUALITY = 92  # resized and cropped images are saved at high quality
MAX_SIDE = 20000


def oriented_size(path: Path) -> tuple[int, int]:
    """Image size as a person sees it, with phone-photo rotation (EXIF orientation) applied."""
    try:
        with Image.open(path) as image:
            width, height = image.size
            orientation = image.getexif().get(0x0112, 1)
    except Exception as exc:
        raise AppError("image_damaged", "This image couldn't be read. It may be damaged.", 422) from exc
    if orientation in (5, 6, 7, 8):
        width, height = height, width
    return width, height


def _encode(image: Image.Image, kind: str, quality: int, quantize: bool = False) -> bytes:
    buffer = io.BytesIO()
    if kind == "jpeg":
        if image.mode != "RGB":
            image = image.convert("RGB")
        image.save(buffer, "JPEG", quality=quality, optimize=True, progressive=True, subsampling=2)
    elif kind == "webp":
        image.save(buffer, "WEBP", quality=quality, method=6)
    else:
        if quantize:
            method = Image.Quantize.FASTOCTREE if image.mode == "RGBA" else Image.Quantize.MEDIANCUT
            image = image.quantize(colors=256, method=method)
        image.save(buffer, "PNG", optimize=True)
    return buffer.getvalue()


def _bundle(results: list[tuple[str, bytes]], kind: str, output: Path, zip_name: str) -> tuple[str, str]:
    """One result is written as a plain image; several are bundled into a ZIP."""
    if len(results) == 1:
        output.write_bytes(results[0][1])
        return kind, results[0][0]
    with zipfile.ZipFile(output, "w", zipfile.ZIP_STORED) as archive:
        for name, data in results:
            archive.writestr(name, data)
    return "zip", zip_name


# ---------- compress ----------


def compress_images(items: list[tuple[Path, str, str]], level: str, output: Path) -> tuple[str, str]:
    """items are (path, original name, kind). Images that cannot be made smaller are
    returned unchanged."""
    settings = LEVELS[level]
    quality = settings["quality"]
    max_side = settings["max_side"]
    _check_total_pixels([path for path, _name, _kind in items])
    try:
        used: set[str] = set()
        results: list[tuple[str, bytes]] = []
        shrunk = 0
        for path, name, kind in items:
            original = path.read_bytes()
            image = _open(path, keep_alpha=(kind != "jpeg"))
            if max(image.size) > max_side:
                scale = max_side / max(image.size)
                new_size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
                image = image.resize(new_size, Image.Resampling.LANCZOS)
            encoded = _encode(image, kind, quality, quantize=(level == "strong"))
            if len(encoded) < len(original):
                data = encoded
                shrunk += 1
            else:
                data = original
            out_name = unique_name(f"{Path(name).stem or 'image'}-compressed", EXTENSIONS[kind], used)
            results.append((out_name, data))
        if shrunk == 0:
            raise AppError(
                "already_optimised",
                "These images are already well optimised, so we couldn't make them smaller. "
                "Try the Maximum level, or keep the originals.",
                422,
            )
        return _bundle(results, items[0][2], output, "compressed-images.zip")
    except AppError:
        raise
    except Exception as exc:
        logger.exception("compress_images failed")
        raise AppError("compress_failed", "These images couldn't be compressed. One may be damaged.", 422) from exc


# ---------- resize ----------


def _target_size(
    width: int,
    height: int,
    mode: str,
    percent: int | None,
    new_width: int | None,
    new_height: int | None,
) -> tuple[int, int]:
    if mode == "percent" and percent:
        target = (round(width * percent / 100), round(height * percent / 100))
    elif mode == "width" and new_width:
        target = (new_width, round(height * new_width / width))
    elif mode == "height" and new_height:
        target = (round(width * new_height / height), new_height)
    elif mode == "exact" and new_width and new_height:
        target = (new_width, new_height)
    else:
        raise AppError("invalid_size", "Enter the size to resize to.", 400)
    return max(1, target[0]), max(1, target[1])


def resize_images(
    items: list[tuple[Path, str, str]],
    mode: str,
    percent: int | None,
    width: int | None,
    height: int | None,
    output: Path,
) -> tuple[str, str]:
    paths = [path for path, _name, _kind in items]
    _check_total_pixels(paths)

    targets: list[tuple[int, int]] = []
    total_pixels = 0
    for path in paths:
        source_width, source_height = oriented_size(path)
        target = _target_size(source_width, source_height, mode, percent, width, height)
        pixels = target[0] * target[1]
        if max(target) > MAX_SIDE or pixels > MAX_IMAGE_PIXELS:
            raise AppError(
                "resize_too_large",
                f"That size is too large. Images can be at most {MAX_SIDE} pixels on a side "
                f"and {MAX_IMAGE_PIXELS // 1_000_000} megapixels in total.",
                422,
            )
        total_pixels += pixels
        targets.append(target)
    if total_pixels > MAX_TOTAL_PIXELS:
        raise AppError("resize_too_large", "These images would be too large together. Try fewer or smaller sizes.", 422)
    try:
        used: set[str] = set()
        results: list[tuple[str, bytes]] = []
        for (path, name, kind), target in zip(items, targets):
            image = _open(path, keep_alpha=(kind != "jpeg"))
            if image.size != target:
                image = image.resize(target, Image.Resampling.LANCZOS)
            out_name = unique_name(f"{Path(name).stem or 'image'}-resized", EXTENSIONS[kind], used)
            results.append((out_name, _encode(image, kind, OUTPUT_QUALITY)))
        return _bundle(results, items[0][2], output, "resized-images.zip")
    except AppError:
        raise
    except Exception as exc:
        logger.exception("resize_images failed")
        raise AppError("resize_failed", "These images couldn't be resized. One may be damaged.", 422) from exc


# ---------- crop ----------


def crop_image(input_path: Path, kind: str, x: int, y: int, width: int, height: int, output: Path) -> None:
    try:
        image = _open(input_path, keep_alpha=(kind != "jpeg"))
        image_width, image_height = image.size
        if width < 1 or height < 1 or x < 0 or y < 0 or x + width > image_width or y + height > image_height:
            raise AppError(
                "invalid_crop",
                f"The crop area must fit inside the image, which is {image_width} \u00d7 {image_height} pixels.",
                400,
            )
        cropped = image.crop((x, y, x + width, y + height))
        output.write_bytes(_encode(cropped, kind, OUTPUT_QUALITY))
    except AppError:
        raise
    except Exception as exc:
        logger.exception("crop_image failed")
        raise AppError("crop_failed", "This image couldn't be cropped. It may be damaged.", 422) from exc