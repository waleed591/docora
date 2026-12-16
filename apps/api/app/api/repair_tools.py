from pathlib import Path

from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel

from app.api.files import _ensure_room, _stream_to_disk
from app.config import Settings, get_settings
from app.core.errors import AppError
from app.core.names import safe_filename
from app.deps import get_job_manager, get_storage
from app.engines.repair import repair_pdf, validate_repair
from app.jobs.manager import JobManager
from app.schemas import FileInfo, JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api", tags=["repair"])


class RepairRequest(BaseModel):
    file_id: str


@router.post("/uploads/damaged", response_model=FileInfo, status_code=201)
async def upload_damaged_pdf(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> FileInfo:
    """Upload for the Repair tool only. It accepts a PDF that normal uploads would refuse as damaged, and keeps it apart
    from normal uploads (in the same separate area as locked files), so no other tool can use it."""
    await _ensure_room(storage, settings)
    file_id = storage.new_id()
    path = storage.data_path("locked", file_id)
    try:
        size, header = await _stream_to_disk(file, path, settings)
        if b"%PDF-" not in header[:1024]:
            raise AppError("unsupported_type", "Please choose a PDF file.", 415)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    stored = storage.commit("locked", file_id, name=safe_filename(file.filename), size=size, kind="pdf", pages=None)
    return FileInfo(id=stored.id, name=stored.name, size=stored.size, kind=stored.kind, pages=None)


@router.post("/tools/repair-pdf", response_model=JobInfo, status_code=202)
def repair_route(
    body: RepairRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = storage.get("locked", body.file_id)
    input_path = storage.data_path("locked", source.id)
    stem = Path(source.name).stem or "document"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            mode = repair_pdf(input_path, out_path, settings.max_pdf_pages)
            pages = validate_repair(out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        suffix = "-repaired-pictures.pdf" if mode == "pictures" else "-repaired.pdf"
        return storage.commit("results", out_id, name=f"{stem}{suffix}", size=out_path.stat().st_size, kind="pdf", pages=pages)

    return job_to_info(jobs.submit("repair-pdf", work))