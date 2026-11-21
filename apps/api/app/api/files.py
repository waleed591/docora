from pathlib import Path

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.core.filetypes import ALLOWED_KINDS, sniff
from app.core.names import safe_filename
from app.deps import get_storage
from app.engines.images import inspect_image
from app.engines.office import inspect_office
from app.engines.pdf import inspect_pdf
from app.engines.pdf_edit import inspect_locked_pdf
from app.schemas import FileInfo
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api", tags=["files"])

CHUNK_SIZE = 1024 * 1024


async def _ensure_room(storage: LocalStorage, settings: Settings) -> None:
    """Refuse new uploads while temporary storage is full, so uploads cannot fill the disk."""
    used = await run_in_threadpool(storage.used_bytes)
    if used >= settings.max_storage_mb * 1024 * 1024:
        raise AppError(
            "storage_full",
            "The server is busy right now. Please try again in a few minutes.",
            503,
            {"Retry-After": "60"},
        )


async def _stream_to_disk(file: UploadFile, path: Path, settings: Settings) -> tuple[int, bytes]:
    """Write the upload to disk in chunks, enforcing the size limit. Returns (size, first bytes)."""
    size = 0
    header = b""
    with open(path, "wb") as out:
        while True:
            chunk = await file.read(CHUNK_SIZE)
            if not chunk:
                break
            size += len(chunk)
            if size > settings.max_upload_bytes:
                raise AppError(
                    "file_too_large",
                    f"This file is larger than the {settings.max_upload_mb} MB limit.",
                    413,
                )
            if len(header) < 2048:
                header = (header + chunk)[:2048]
            out.write(chunk)

    if size == 0:
        raise AppError("file_empty", "This file is empty.", 400)
    return size, header


@router.post("/uploads", response_model=FileInfo, status_code=201)
async def upload_file(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> FileInfo:
    await _ensure_room(storage, settings)
    file_id = storage.new_id()
    path = storage.data_path("uploads", file_id)

    try:
        size, header = await _stream_to_disk(file, path, settings)

        kind = sniff(header)
        if kind not in ALLOWED_KINDS:
            raise AppError("unsupported_type", "This file type isn't supported.", 415)

        pages = None
        if kind == "pdf":
            pages = await run_in_threadpool(inspect_pdf, path, settings.max_pdf_pages)
        elif kind == "ooxml":
            kind = await run_in_threadpool(inspect_office, path)  # becomes docx, xlsx or pptx
        else:
            await run_in_threadpool(inspect_image, path)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    stored = storage.commit(
        "uploads",
        file_id,
        name=safe_filename(file.filename),
        size=size,
        kind=kind,
        pages=pages,
    )
    return FileInfo(id=stored.id, name=stored.name, size=stored.size, kind=stored.kind, pages=stored.pages)


@router.post("/uploads/locked", response_model=FileInfo, status_code=201)
async def upload_locked_pdf(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> FileInfo:
    """Upload for the Unlock tool only: a password-protected PDF, kept apart from normal uploads."""
    await _ensure_room(storage, settings)
    file_id = storage.new_id()
    path = storage.data_path("locked", file_id)

    try:
        size, header = await _stream_to_disk(file, path, settings)
        if sniff(header) != "pdf":
            raise AppError("unsupported_type", "Please choose a PDF file.", 415)
        await run_in_threadpool(inspect_locked_pdf, path)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    stored = storage.commit(
        "locked", file_id, name=safe_filename(file.filename), size=size, kind="pdf", pages=None
    )
    return FileInfo(id=stored.id, name=stored.name, size=stored.size, kind=stored.kind, pages=None)