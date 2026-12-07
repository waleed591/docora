from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.pdf_tools import _pdf_source
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.flatten import flatten_pdf, validate_flatten
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["flatten"])

MAX_FLATTEN_PAGES = 100


class FlattenRequest(BaseModel):
    file_id: str
    dpi: Literal[150, 200, 300] = 200


@router.post("/flatten-pdf", response_model=JobInfo, status_code=202)
def flatten_route(
    body: FlattenRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0
    if total > MAX_FLATTEN_PAGES:
        raise AppError(
            "too_many_pages_for_flatten",
            f"This PDF has {total} pages. Flatten handles up to {MAX_FLATTEN_PAGES} at a time. Use Split PDF first.",
            400,
        )
    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}-flattened.pdf"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            flatten_pdf(input_path, out_path, body.dpi)
            validate_flatten(out_path, total)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=total)

    return job_to_info(jobs.submit("flatten-pdf", work))