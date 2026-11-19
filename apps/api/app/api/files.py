from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.core.filetypes import ALLOWED_KINDS, sniff
from app.core.names import safe_filename
from app.deps import get_storage
from app.engines.images import inspect_image
from app.engines.pdf import inspect_pdf
from app.schemas import FileInfo
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api", tags=["files"])

CHUNK_SIZE = 1024 * 1024


@router.post("/uploads", response_model=FileInfo, status_code=201)
async def upload_file(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> FileInfo:
    file_id = storage.new_id()
    path = storage.data_path("uploads", file_id)
    size = 0
    header = b""

    try:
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

        kind = sniff(header)
        if kind not in ALLOWED_KINDS:
            raise AppError("unsupported_type", "This file type isn't supported.", 415)

        pages = None
        if kind == "pdf":
            pages = await run_in_threadpool(inspect_pdf, path, settings.max_pdf_pages)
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