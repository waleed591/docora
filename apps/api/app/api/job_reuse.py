from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from app.api.job_routes import _finished
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.jobs.manager import JobManager
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/jobs", tags=["jobs"])

REUSABLE_KINDS = {"pdf", "png", "jpeg", "webp", "docx", "xlsx", "pptx"}


@router.get("/{job_id}/file")
def result_file(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> FileResponse:
    """The bytes of a finished result, so the page can hand it to another tool as that tool's input.

    It is sent as a generic binary type rather than a PDF, so extensions that hijack PDF downloads leave it alone.
    """
    stored = _finished(job_id, jobs, storage)
    if stored.kind not in REUSABLE_KINDS:
        raise AppError("not_reusable", "This result can't be used as the input of another tool.", 400)
    return FileResponse(
        storage.data_path("results", stored.id),
        media_type="application/octet-stream",
        content_disposition_type="inline",
    )