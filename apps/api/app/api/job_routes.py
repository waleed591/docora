from fastapi import APIRouter, Depends
from fastapi import Path as PathParam
from fastapi.responses import FileResponse, Response

from app.core.errors import AppError
from app.core.filetypes import MIME_TYPES
from app.deps import get_job_manager, get_storage
from app.engines.render import count_pdf_pages, render_thumbnail_png
from app.jobs.manager import JobManager, JobStatus
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/jobs", tags=["jobs"])

THUMBNAIL_SIDE = 320


def _pdf_result(job_id: str, jobs: JobManager, storage: LocalStorage) -> StoredFile:
    """The finished PDF result of a job, or a clear error if there isn't one."""
    job = jobs.get(job_id)
    if job.status != JobStatus.SUCCEEDED or not job.result_file_id:
        raise AppError("job_not_ready", "The result isn't ready yet.", 409)
    stored = storage.get("results", job.result_file_id)
    if stored.kind != "pdf":
        raise AppError("not_previewable", "Only PDF results can be previewed.", 400)
    return stored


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


@router.get("/{job_id}/preview")
def preview_result(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> FileResponse:
    """The result for on-screen viewing. Only PDFs are served, and inline rather than as an attachment."""
    stored = _pdf_result(job_id, jobs, storage)
    return FileResponse(
        storage.data_path("results", stored.id),
        media_type="application/pdf",
        filename=stored.name,
        content_disposition_type="inline",
    )


@router.get("/{job_id}/thumbnails")
def thumbnail_info(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """How many pages the PDF result has, so the page knows how many thumbnails to ask for."""
    stored = _pdf_result(job_id, jobs, storage)
    pages = stored.pages or count_pdf_pages(storage.data_path("results", stored.id))
    return {"pages": pages}


@router.get("/{job_id}/thumbnails/{page}")
def thumbnail(
    job_id: str,
    page: int = PathParam(ge=1, le=100000),
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> Response:
    """One page of the PDF result as a small PNG image, rendered from the actual result file."""
    stored = _pdf_result(job_id, jobs, storage)
    png = render_thumbnail_png(storage.data_path("results", stored.id), page, THUMBNAIL_SIDE)
    return Response(content=png, media_type="image/png")