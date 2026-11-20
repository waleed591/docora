"""Identify files by their contents, never by their extension."""

ALLOWED_KINDS = {"pdf", "png", "jpeg", "webp"}  # Office formats are added in Phase 3

MIME_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "zip": "application/zip",
    "txt": "text/plain; charset=utf-8",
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
    return None