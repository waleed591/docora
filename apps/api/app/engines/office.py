import logging
import os
import shutil
import signal
import subprocess
import tempfile
import threading
import zipfile
from pathlib import Path

from pypdf import PdfReader

from app.core.errors import AppError

logger = logging.getLogger("docora.office")

MAX_ENTRIES = 5000
MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024
MAX_ENTRY_RATIO = 1000  # an entry over RATIO_CHECK_MIN_BYTES that expands this much is suspicious
RATIO_CHECK_MIN_BYTES = 5 * 1024 * 1024

EXTENSIONS = {"docx": ".docx", "xlsx": ".xlsx", "pptx": ".pptx"}
MARKERS = (
    ("word/document.xml", "docx"),
    ("xl/workbook.xml", "xlsx"),
    ("ppt/presentation.xml", "pptx"),
)
WINDOWS_DEFAULTS = (
    r"C:\Program Files\LibreOffice\program\soffice.exe",
    r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
)
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

# LibreOffice cannot run two conversions on one profile at the same time.
_CONVERT_LOCK = threading.Lock()


def inspect_office(path: Path) -> str:
    """Confirm an upload is a genuine .docx, .xlsx or .pptx and return which one.

    Checks the ZIP structure and the declared sizes. Declared sizes can be forged, so
    these checks reduce risk but are not a substitute for isolating the converter.
    """
    names: set[str] = set()
    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            if len(infos) > MAX_ENTRIES:
                raise AppError("office_too_complex", "This file contains too many parts to process safely.", 400)
            total = 0
            for info in infos:
                names.add(info.filename)
                total += info.file_size
                ratio = info.file_size / max(info.compress_size, 1)
                if info.file_size > RATIO_CHECK_MIN_BYTES and ratio > MAX_ENTRY_RATIO:
                    raise AppError("office_too_large", "This file expands to too large a size to process safely.", 400)
            if total > MAX_UNCOMPRESSED_BYTES:
                raise AppError("office_too_large", "This file expands to too large a size to process safely.", 400)
    except AppError:
        raise
    except (zipfile.BadZipFile, OSError, ValueError, NotImplementedError, RuntimeError) as exc:
        raise AppError(
            "office_damaged", "This file appears to be damaged or isn't a valid Office document.", 400
        ) from exc

    if any(name.lower().endswith("vbaproject.bin") for name in names):
        raise AppError(
            "macros_not_supported",
            "This file contains macros, which aren't supported. Save a copy without macros and try again.",
            400,
        )
    if "[Content_Types].xml" in names:
        for marker, kind in MARKERS:
            if marker in names:
                return kind
    raise AppError("unsupported_type", "This file type isn't supported.", 415)


def find_libreoffice(configured: str | None = None) -> str:
    """Locate soffice: the configured path, then PATH, then the usual Windows install folders."""
    for candidate in (
        configured,
        shutil.which("soffice"),
        shutil.which("libreoffice"),
        *WINDOWS_DEFAULTS,
    ):
        if candidate and Path(candidate).is_file():
            return str(candidate)
    raise AppError("office_unavailable", "Office conversion isn't set up on this server yet.", 503)


class LibreOffice:
    """Runs LibreOffice headless to turn Office files into PDF. Arguments are passed as a list, never through a shell."""

    def __init__(self, command: str, profile_dir: Path, timeout_seconds: int = 120) -> None:
        self.command = command
        self.profile_dir = Path(profile_dir)
        self.timeout_seconds = timeout_seconds

    def convert_to_pdf(self, input_path: Path, kind: str, output_path: Path, max_pages: int) -> int:
        """Convert one document. Returns the page count of the PDF."""
        extension = EXTENSIONS[kind]
        self.profile_dir.parent.mkdir(parents=True, exist_ok=True)
        with _CONVERT_LOCK:
            with tempfile.TemporaryDirectory(prefix="docora-office-") as tmp:
                tmp_dir = Path(tmp)
                # The file gets a fixed safe name with the right extension; the user's filename is never used.
                source = tmp_dir / f"input{extension}"
                shutil.copyfile(input_path, source)
                out_dir = tmp_dir / "out"
                out_dir.mkdir()

                self._run(source, out_dir)

                produced = out_dir / "input.pdf"
                if not produced.is_file() or produced.stat().st_size == 0:
                    raise AppError(
                        "conversion_failed",
                        "This file couldn't be converted. It may be damaged or use features that aren't supported.",
                        422,
                    )
                try:
                    pages = len(PdfReader(str(produced)).pages)
                except Exception as exc:
                    raise AppError("conversion_failed", "The converted file couldn't be read.", 422) from exc
                if pages == 0:
                    raise AppError("conversion_failed", "The converted file has no pages.", 422)
                if pages > max_pages:
                    raise AppError(
                        "output_too_long",
                        f"The converted PDF would have {pages} pages. The limit is {max_pages}.",
                        422,
                    )
                shutil.move(str(produced), str(output_path))
        return pages

    def _run(self, source: Path, out_dir: Path) -> None:
        args = [
            self.command,
            "--headless",
            "--norestore",
            "--nolockcheck",
            "--nodefault",
            "--nofirststartwizard",
            f"-env:UserInstallation={self.profile_dir.resolve().as_uri()}",
            "--convert-to",
            "pdf",
            "--outdir",
            str(out_dir),
            str(source),
        ]
        extra: dict = {"creationflags": NO_WINDOW} if os.name == "nt" else {"start_new_session": True}
        try:
            process = subprocess.Popen(
                args,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                **extra,
            )
        except OSError as exc:
            logger.exception("Could not start LibreOffice")
            raise AppError("office_unavailable", "Office conversion isn't available on this server right now.", 503) from exc

        try:
            _stdout, stderr = process.communicate(timeout=self.timeout_seconds)
        except subprocess.TimeoutExpired as exc:
            self._kill(process)
            shutil.rmtree(self.profile_dir, ignore_errors=True)  # a killed run can leave a broken profile
            raise AppError(
                "office_timeout", "Converting this file took too long. Try a smaller or simpler file.", 422
            ) from exc

        if process.returncode != 0:
            logger.error("LibreOffice failed (code %s): %s", process.returncode, stderr.decode("utf-8", "replace")[-500:])
            raise AppError(
                "conversion_failed",
                "This file couldn't be converted. It may be damaged or use features that aren't supported.",
                422,
            )

    @staticmethod
    def _kill(process: subprocess.Popen) -> None:
        """Stop LibreOffice and everything it started. The launcher spawns a second process, so killing just one isn't enough."""
        try:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                    capture_output=True,
                    check=False,
                    creationflags=NO_WINDOW,
                )
            else:
                os.killpg(process.pid, signal.SIGKILL)
        except (OSError, ProcessLookupError):
            process.kill()
        try:
            process.communicate(timeout=10)
        except Exception:
            pass