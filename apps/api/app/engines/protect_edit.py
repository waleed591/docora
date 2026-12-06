import logging
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError
from app.engines.pdf_edit import _engine_errors

logger = logging.getLogger("docora.protect_edit")


def protect_in_place(path: Path, password: str) -> None:
    """Encrypts a file with AES-256, needing the password to open it, and replaces it with the result."""
    staged = path.with_name(path.name + ".protected")
    try:
        with _engine_errors("protect_failed", "The PDF couldn't be password-protected."):
            writer = PdfWriter(clone_from=str(path))
            writer.encrypt(user_password=password, algorithm="AES-256")
            with open(staged, "wb") as handle:
                writer.write(handle)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def validate_protection(path: Path, password: str, expected_pages: int) -> None:
    """Checks the saved file is encrypted, that no password at all doesn't open it, and that the right one does."""
    try:
        reader = PdfReader(str(path))
        if not reader.is_encrypted:
            raise ValueError("the result is not encrypted")
        if int(reader.decrypt("")) != 0:
            raise ValueError("the result opens without a password")
        if int(reader.decrypt(password)) == 0:
            raise ValueError("the result does not open with the password")
        if len(reader.pages) != expected_pages:
            raise ValueError(f"expected {expected_pages} pages but found {len(reader.pages)}")
    except Exception as exc:
        logger.error("The protected PDF failed its check: %s", exc)  # never the password itself
        raise AppError(
            "export_invalid",
            "The protected PDF didn't pass its check, so it was not saved. Please try again.",
            422,
        ) from exc