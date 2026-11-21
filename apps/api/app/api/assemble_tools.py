from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.assemble import assemble_pdf
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["assemble"])

MAX_FILES = 20


class PageItem(BaseModel):
    file_id: str
    page: int = Field(ge=1, le=100000)
    rotation: Literal[0, 90, 180, 270] = 0  # added clockwise to the page's own rotation


class AssembleRequest(BaseModel):
    items: list[PageItem] = Field(min_length=1, max_length=1000)


@router.post("/assemble-pdf", response_model=JobInfo, status_code=202)
def assemble_route(
    body: AssembleRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    if len(body.items) > settings.max_total_pages:
        raise AppError(
            "too_many_pages",
            f"That is {len(body.items)} pages. The limit is {settings.max_total_pages}.",
            400,
        )

    ids = list(dict.fromkeys(item.file_id for item in body.items))  # unique, in order of first use
    if len(ids) > MAX_FILES:
        raise AppError("too_many_files", f"You can combine at most {MAX_FILES} files at a time.", 400)

    files = {file_id: storage.get("uploads", file_id) for file_id in ids}
    for stored in files.values():
        if stored.kind != "pdf":
            raise AppError("wrong_file_type", f"\u201c{stored.name}\u201d is not a PDF.", 400)

    for item in body.items:
        stored = files[item.file_id]
        if item.page > (stored.pages or 0):
            raise AppError(
                "invalid_page",
                f"Page {item.page} doesn't exist in \u201c{stored.name}\u201d, which has {stored.pages} pages.",
                400,
            )

    sources = {file_id: storage.data_path("uploads", file_id) for file_id in ids}
    items = [(item.file_id, item.page, item.rotation) for item in body.items]
    if len(ids) > 1:
        out_name = "merged.pdf"
    else:
        out_name = f"{Path(files[ids[0]].name).stem or 'document'}-organized.pdf"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            pages = assemble_pdf(sources, items, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=pages
        )

    return job_to_info(jobs.submit("assemble-pdf", work))