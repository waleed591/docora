from fastapi import APIRouter, Depends
from fastapi import Path as PathParam

from app.api.job_routes import _pdf_result
from app.deps import get_job_manager, get_storage
from app.engines.pdf_text import extract_page_text
from app.jobs.manager import JobManager
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("/{job_id}/text/{page}")
def page_text(
    job_id: str,
    page: int = PathParam(ge=1, le=100000),
    jobs: JobManager = Depends(get_job_manager),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """The text held by one page of a PDF result, read back out of the actual result file."""
    stored = _pdf_result(job_id, jobs, storage)
    text, truncated = extract_page_text(storage.data_path("results", stored.id), page)
    return {"page": page, "text": text, "truncated": truncated}