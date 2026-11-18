from pathlib import Path

from pypdf import PdfReader, PdfWriter

from app.core.errors import AppError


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