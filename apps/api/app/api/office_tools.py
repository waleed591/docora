from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_libreoffice, get_storage
from app.engines.office import LibreOffice
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["office"])

SOURCE_KINDS = {"word": "docx", "excel": "xlsx", "powerpoint": "pptx"}
SOURCE_LABELS = {"word": "a Word (.docx)", "excel": "an Excel (.xlsx)", "powerpoint": "a PowerPoint (.pptx)"}


class OfficeToPdfRequest(BaseModel):
    file_id: str
    source: Literal["word", "excel", "powerpoint"]


@router.post("/office-to-pdf", response_model=JobInfo, status_code=202)
def office_to_pdf_route(
    body: OfficeToPdfRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
    office: LibreOffice = Depends(get_libreoffice),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    expected = SOURCE_KINDS[body.source]
    if source.kind != expected:
        raise AppError(
            "wrong_file_type", f"\u201c{source.name}\u201d is not {SOURCE_LABELS[body.source]} file.", 400
        )

    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}.pdf"
    max_pages = settings.max_pdf_pages

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            pages = office.convert_to_pdf(input_path, expected, out_path, max_pages)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=pages
        )

    return job_to_info(jobs.submit("office-to-pdf", work))