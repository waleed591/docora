import os
from pathlib import Path

from PIL import Image
from pypdf import PdfReader

from app.engines.pdf import MAX_IMAGE_SIDE, compress_pdf


def big_image_pdf(path: Path, side: int = 1800) -> None:
    image = Image.frombytes("RGB", (side, side), os.urandom(side * side * 3))
    image.save(path, "PDF", resolution=150.0)


def test_strong_compression_downscales_and_shrinks(tmp_path):
    source = tmp_path / "big.pdf"
    output = tmp_path / "out.pdf"
    big_image_pdf(source)

    new_size = compress_pdf(source, output, "strong")

    assert new_size == output.stat().st_size
    assert new_size < source.stat().st_size * 0.75

    page = PdfReader(str(output)).pages[0]
    width, height = page.images[0].image.size
    assert max(width, height) <= MAX_IMAGE_SIDE["strong"]


def test_light_level_keeps_more_detail_than_strong(tmp_path):
    source = tmp_path / "big.pdf"
    big_image_pdf(source)

    light = compress_pdf(source, tmp_path / "light.pdf", "low")
    strong = compress_pdf(source, tmp_path / "strong.pdf", "strong")

    assert strong < light