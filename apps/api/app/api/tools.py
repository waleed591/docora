from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.pdf import merge_pdfs
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["tools"])


class MergeRequest(BaseModel):
    file_ids: list[str] = Field(min_length=2, max_length=20)


@router.post("/merge-pdf", response_model=JobInfo, status_code=202)
def merge_pdf(
    body: MergeRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    files = [storage.get("uploads", file_id) for file_id in body.file_ids]

    for f in files:
        if f.kind != "pdf":
            raise AppError("wrong_file_type", f"\u201c{f.name}\u201d is not a PDF.", 400)

    total_pages = sum(f.pages or 0 for f in files)
    if total_pages > settings.max_total_pages:
        raise AppError(
            "too_many_pages",
            f"These files have {total_pages} pages in total. The limit is {settings.max_total_pages}.",
            400,
        )

    inputs = [storage.data_path("uploads", f.id) for f in files]

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            pages = merge_pdfs(inputs, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results",
            out_id,
            name="merged.pdf",
            size=out_path.stat().st_size,
            kind="pdf",
            pages=pages,
        )

    return job_to_info(jobs.submit("merge-pdf", work))