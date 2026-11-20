import logging
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError
from app.engines.render import render_pages_to_pngs

logger = logging.getLogger("docora.ocr")

MIN_TEXT_CHARS = 20  # a page with at least this much real text is not scanned
MAX_OCR_PIXELS = 25_000_000
MAX_LANGUAGE_PARTS = 3
WINDOWS_DEFAULTS = (
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
)
_LANGUAGE_LINE = re.compile(r"^[A-Za-z0-9_]+$")

LANGUAGE_NAMES = {
    "eng": "English", "deu": "German", "fra": "French", "spa": "Spanish", "ita": "Italian",
    "por": "Portuguese", "nld": "Dutch", "pol": "Polish", "rus": "Russian", "tur": "Turkish",
    "ara": "Arabic", "urd": "Urdu", "hin": "Hindi", "jpn": "Japanese", "kor": "Korean",
    "chi_sim": "Chinese (Simplified)", "chi_tra": "Chinese (Traditional)",
}


def find_tesseract(configured: str | None = None) -> str:
    """Locate tesseract: the configured path, then PATH, then the usual Windows install folders."""
    for candidate in (configured, shutil.which("tesseract"), *WINDOWS_DEFAULTS):
        if candidate and Path(candidate).is_file():
            return str(candidate)
    raise AppError("ocr_unavailable", "Text recognition isn't set up on this server yet.", 503)


class Tesseract:
    """Thin wrapper around the tesseract command line. Arguments are always passed as a list, never through a shell."""

    def __init__(self, command: str, timeout_seconds: int = 120) -> None:
        self.command = command
        self.timeout_seconds = timeout_seconds
        self._languages: list[str] | None = None

    def _run(self, args: list[str], timeout: int) -> subprocess.CompletedProcess:
        env = {**os.environ, "OMP_THREAD_LIMIT": "2"}  # stop Tesseract grabbing every core
        try:
            return subprocess.run(
                [self.command, *args],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                env=env,
                stdin=subprocess.DEVNULL,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise AppError(
                "ocr_timeout",
                "Text recognition took too long. Try a smaller file or fewer pages.",
                422,
            ) from exc
        except OSError as exc:
            logger.exception("Could not run tesseract")
            raise AppError("ocr_unavailable", "Text recognition isn't available on this server right now.", 503) from exc

    def languages(self) -> list[str]:
        if self._languages is None:
            result = self._run(["--list-langs"], timeout=30)
            lines = (result.stdout + "\n" + result.stderr).splitlines()
            found = {line.strip() for line in lines if _LANGUAGE_LINE.match(line.strip())}
            self._languages = sorted(found - {"osd"})
        return self._languages

    def validate_language(self, language: str) -> str:
        parts = language.split("+")
        installed = self.languages()
        if len(parts) > MAX_LANGUAGE_PARTS or any(part not in installed for part in parts):
            raise AppError("invalid_language", "That language isn't installed on this server.", 400)
        return language

    def recognise(self, image_path: Path, out_base: Path, language: str, outputs: tuple[str, ...]) -> None:
        """Run OCR on one image. Writes <out_base>.pdf and/or <out_base>.txt."""
        result = self._run(
            [str(image_path), str(out_base), "-l", language, *outputs],
            timeout=self.timeout_seconds,
        )
        if result.returncode != 0:
            logger.error("tesseract failed (code %s): %s", result.returncode, result.stderr[-500:])
            raise AppError("ocr_failed", "Text recognition failed for this file. It may be damaged.", 422)


def _read_text(base: Path) -> str:
    path = Path(f"{base}.txt")
    return path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""


def _has_text(page) -> bool:
    try:
        text = page.extract_text() or ""
    except Exception:
        return False
    return len("".join(text.split())) >= MIN_TEXT_CHARS


def make_searchable_pdf(
    tesseract: Tesseract,
    input_path: Path,
    output_path: Path,
    language: str,
    dpi: int,
    skip_text: bool,
) -> tuple[int, int]:
    """Add an invisible text layer to scanned pages. Returns (pages recognised, pages kept as they were)."""
    try:
        reader = PdfReader(str(input_path))
        total = len(reader.pages)
        to_recognise = [
            number
            for number, page in enumerate(reader.pages, start=1)
            if not (skip_text and _has_text(page))
        ]
    except Exception as exc:
        raise AppError("pdf_damaged", "This PDF appears to be damaged or isn't a valid PDF.", 422) from exc

    if not to_recognise:
        raise AppError(
            "already_searchable",
            "Every page of this PDF already contains text, so there is nothing to recognise.",
            422,
        )

    with tempfile.TemporaryDirectory(prefix="docora-ocr-") as tmp:
        tmp_dir = Path(tmp)
        images = render_pages_to_pngs(input_path, to_recognise, dpi, tmp_dir)

        recognised: dict[int, PdfReader] = {}
        found_text = False
        for number, image_path in zip(to_recognise, images):
            base = tmp_dir / f"ocr-{number}"
            tesseract.recognise(image_path, base, language, ("pdf", "txt"))
            if _read_text(base).strip():
                found_text = True
            recognised[number] = PdfReader(f"{base}.pdf")
            image_path.unlink(missing_ok=True)

        if not found_text:
            raise AppError(
                "no_text_found",
                "No text could be recognised. The scan may be too faint or blurry, or the language may be wrong.",
                422,
            )

        writer = PdfWriter()
        for number in range(1, total + 1):
            if number in recognised:
                writer.add_page(recognised[number].pages[0])
            else:
                writer.add_page(reader.pages[number - 1])
        with open(output_path, "wb") as handle:
            writer.write(handle)

    return len(to_recognise), total - len(to_recognise)


def image_to_text(tesseract: Tesseract, input_path: Path, output_path: Path, language: str) -> int:
    """Recognise the text in one image and write it as UTF-8. Returns the number of characters found."""
    try:
        with Image.open(input_path) as source:
            image = ImageOps.exif_transpose(source)
            image.load()
        if image.mode in ("RGBA", "LA", "P"):
            rgba = image.convert("RGBA")
            flat = Image.new("RGB", rgba.size, (255, 255, 255))
            flat.paste(rgba, mask=rgba.getchannel("A"))
            image = flat
        else:
            image = image.convert("RGB")
        pixels = image.width * image.height
        if pixels > MAX_OCR_PIXELS:
            scale = (MAX_OCR_PIXELS / pixels) ** 0.5
            image = image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))))
    except Exception as exc:
        raise AppError("image_damaged", "This image couldn't be read. It may be damaged.", 422) from exc

    with tempfile.TemporaryDirectory(prefix="docora-ocr-") as tmp:
        tmp_dir = Path(tmp)
        image_path = tmp_dir / "input.png"
        image.save(image_path, "PNG")
        base = tmp_dir / "result"
        tesseract.recognise(image_path, base, language, ("txt",))
        text = _read_text(base)

    if not text.strip():
        raise AppError(
            "no_text_found",
            "No text could be recognised in this image. It may be too faint or blurry, or the language may be wrong.",
            422,
        )
    output_path.write_text(text, encoding="utf-8")
    return len(text.strip())