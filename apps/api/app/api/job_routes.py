import zipfile
from pathlib import Path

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
IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
SINGLE_IMAGE_KINDS = {"png", "jpeg", "webp"}
MAX_LISTED_IMAGES = 200
MAX_IMAGE_BYTES = 40 * 1024 * 1024


def _finished(job_id: str, jobs: JobManager, storage: LocalStorage) -> StoredFile:
    """The stored result of a job that has succeeded, or a clear error."""
    job = jobs.get(job_id)
    if job.status != JobStatus.SUCCEEDED or not job.result_file_id:
        raise AppError("job_not_ready", "The result isn't ready yet.", 409)
    return storage.get("results", job.result_file_id)


def _pdf_result(job_id: str, jobs: JobManager, storage: LocalStorage) -> StoredFile:
    stored = _finished(job_id, jobs, storage)
    if stored.kind != "pdf":
        raise AppError("not_previewable", "Only PDF results can be previewed.", 400)
    return stored


def _image_names(stored: StoredFile, storage: LocalStorage) -> list[str]:
    """The images a result holds: itself if it is one image, or the images inside a ZIP."""
    if stored.kind in SINGLE_IMAGE_KINDS:
        return [stored.name]
    if stored.kind == "zip":
        try:
            with zipfile.ZipFile(storage.data_path("results", stored.id)) as archive:
                names = [
                    info.filename
                    for info in archive.infolist()
                    if not info.is_dir() and Path(info.filename).suffix.lower() in IMAGE_TYPES
                ]
        except zipfile.BadZipFile:
            names = []
        if names:
            return names[:MAX_LISTED_IMAGES]
    raise AppError("not_previewable", "This result has no images to preview.", 400)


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
    stored = _finished(job_id, jobs, storage)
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


@router.get("/{job_id}/images")
def image_list(
    job_id: str,
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """The images in a result (one image, or the images inside its ZIP), for previewing."""
    stored = _finished(job_id, jobs, storage)
    names = _image_names(stored, storage)
    return {"images": [{"index": index, "name": Path(name).name} for index, name in enumerate(names)]}


@router.get("/{job_id}/images/{index}")
def image_entry(
    job_id: str,
    index: int = PathParam(ge=0, le=100000),
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> Response:
    """One image from a result, served inline."""
    stored = _finished(job_id, jobs, storage)
    names = _image_names(stored, storage)
    if index >= len(names):
        raise AppError("invalid_image", "That image doesn't exist in this result.", 404)

    path = storage.data_path("results", stored.id)
    if stored.kind in SINGLE_IMAGE_KINDS:
        return FileResponse(path, media_type=MIME_TYPES[stored.kind], content_disposition_type="inline")

    name = names[index]
    with zipfile.ZipFile(path) as archive:
        info = archive.getinfo(name)
        if info.file_size > MAX_IMAGE_BYTES:
            raise AppError("not_previewable", "This image is too large to preview.", 400)
        data = archive.read(info)
    return Response(content=data, media_type=IMAGE_TYPES[Path(name).suffix.lower()])