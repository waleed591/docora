from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from app.core.errors import AppError
from app.core.filetypes import MIME_TYPES
from app.deps import get_job_manager, get_storage
from app.jobs.manager import JobManager, JobStatus
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("/{job_id}", response_model=JobInfo)
def job_status(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> JobInfo:
    job = jobs.get(job_id)
    info = job_to_info(job)
    if job.result_file_id:
        try:
            info.result_size = storage.get("results", job.result_file_id).size
        except AppError:
            pass  # the result has already expired
    return info


@router.get("/{job_id}/download")
def download_result(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> FileResponse:
    job = jobs.get(job_id)
    if job.status != JobStatus.SUCCEEDED or not job.result_file_id:
        raise AppError("job_not_ready", "The result isn't ready yet.", 409)
    stored = storage.get("results", job.result_file_id)
    return FileResponse(
        storage.data_path("results", stored.id),
        media_type=MIME_TYPES.get(stored.kind, "application/octet-stream"),
        filename=stored.name,
    )