"""Identify files by their contents, never by their extension."""

# "ooxml" is any ZIP container. The upload route opens it to decide whether it is
# really a Word, Excel or PowerPoint file, and turns it into docx, xlsx or pptx.
ALLOWED_KINDS = {"pdf", "png", "jpeg", "webp", "ooxml"}

MIME_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "zip": "application/zip",
    "txt": "text/plain; charset=utf-8",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}


def sniff(header: bytes) -> str | None:
    """Return the detected file kind from the first bytes of a file, or None."""
    if b"%PDF-" in header[:1024]:
        return "pdf"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if header.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    if header.startswith(b"PK\x03\x04"):
        return "ooxml"
    return None