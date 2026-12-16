import logging
import threading
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

from app.core.errors import AppError
from app.engines.images import _check_total_pixels, _open

logger = logging.getLogger("docora.background")

MAX_SIDE = 4096  # larger pictures are scaled down first
WORK_SIDE = 700  # solid-colour detection runs on a copy this size
MODEL_SIDE = 320  # the model's input size
MIN_REMOVED = 0.03  # solid mode: less than this much background found means there isn't one
MAX_REMOVED = 0.995  # and more than this means nothing would be left

_sessions: dict[str, Any] = {}
_lock = threading.Lock()


def solid_mask(image: Image.Image, tolerance: int) -> tuple[Image.Image, float]:
    """A mask (white = keep) that removes the background colour connected to the picture's edges. Returns (mask, fraction removed)."""
    scale = min(1.0, WORK_SIDE / max(image.size))
    small = image.convert("RGB")
    if scale < 1.0:
        small = small.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.BILINEAR)
    width, height = small.size
    pixels = small.load()
    edge = (
        [(x, 0) for x in range(width)]
        + [(x, height - 1) for x in range(width)]
        + [(0, y) for y in range(height)]
        + [(width - 1, y) for y in range(height)]
    )
    samples = [pixels[x, y] for x, y in edge]
    background = tuple(sorted(sample[channel] for sample in samples)[len(samples) // 2] for channel in range(3))

    red, green, blue = ImageChops.difference(small, Image.new("RGB", small.size, background)).split()
    largest = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    limit = tolerance * 2.55
    near = largest.point(lambda value: 255 if value <= limit else 0)
    for x, y in dict.fromkeys(edge):
        if near.getpixel((x, y)) == 255:
            ImageDraw.floodfill(near, (x, y), 128)
    removed = near.histogram()[128] / (width * height)

    mask = near.point(lambda value: 0 if value == 128 else 255).filter(ImageFilter.GaussianBlur(1))
    if mask.size != image.size:
        mask = mask.resize(image.size, Image.Resampling.BICUBIC)
    return mask, removed


def load_session(path: Path):
    try:
        import onnxruntime
    except ImportError as exc:
        raise AppError("model_missing", "The background-removal engine isn't installed on the server.", 503) from exc
    return onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])


def get_session(path: Path):
    key = str(path)
    with _lock:
        if key not in _sessions:
            try:
                _sessions[key] = load_session(path)
            except AppError:
                raise
            except Exception as exc:
                logger.error("The background model couldn't be loaded: %s", type(exc).__name__)
                raise AppError("model_missing", "The background-removal model couldn't be loaded on the server.", 503) from exc
        return _sessions[key]


def model_mask(image: Image.Image, session: Any) -> Image.Image:
    """A mask (white = keep) from a U2-Net style model, scaled back to the picture's size."""
    import numpy as np

    small = image.convert("RGB").resize((MODEL_SIDE, MODEL_SIDE), Image.Resampling.LANCZOS)
    array = np.asarray(small, dtype=np.float32)
    array = array / max(float(array.max()), 1e-6)
    array = (array - np.array([0.485, 0.456, 0.406], dtype=np.float32)) / np.array([0.229, 0.224, 0.225], dtype=np.float32)
    tensor = array.transpose(2, 0, 1)[None].astype(np.float32)
    name = session.get_inputs()[0].name
    prediction = np.asarray(session.run(None, {name: tensor})[0])[0, 0]
    low, high = float(prediction.min()), float(prediction.max())
    prediction = (prediction - low) / max(high - low, 1e-6)
    mask = Image.fromarray((prediction * 255).astype("uint8"), "L")
    return mask.resize(image.size, Image.Resampling.LANCZOS)


def remove_background(source: Path, output: Path, mode: str, tolerance: int, model: Path | None) -> None:
    """Saves the picture as a PNG with its background made transparent."""
    _check_total_pixels([source])
    try:
        image = _open(source, keep_alpha=True)
        if max(image.size) > MAX_SIDE:
            image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
        rgb = image.convert("RGB")
        if mode == "solid":
            mask, removed = solid_mask(rgb, tolerance)
            if removed < MIN_REMOVED:
                raise AppError(
                    "background_not_found",
                    "No plain background was found around the edges of this picture. Try Photo mode, or raise the tolerance.",
                    422,
                )
            if removed > MAX_REMOVED:
                raise AppError("nothing_left", "The whole picture looks like background, so nothing would be left. Lower the tolerance.", 422)
        else:
            if model is None:
                raise AppError("model_missing", "Photo mode needs a background-removal model on the server.", 503)
            mask = model_mask(rgb, get_session(model))
            kept = ImageStat.Stat(mask).mean[0] / 255
            if kept > 0.995:
                raise AppError("background_not_found", "No background was found to remove in this picture.", 422)
            if kept < 0.005:
                raise AppError("subject_not_found", "No subject was found in this picture, so nothing would be left.", 422)
        if image.mode == "RGBA":
            mask = ImageChops.multiply(mask, image.getchannel("A"))
        result = rgb.copy()
        result.putalpha(mask)
        result.save(output, "PNG", optimize=True)
    except AppError:
        raise
    except Exception as exc:
        logger.exception("remove_background failed")
        raise AppError("background_failed", "The background couldn't be removed from this picture.", 422) from exc