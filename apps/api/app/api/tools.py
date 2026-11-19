from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.pdf import compress_pdf, merge_pdfs, parse_ranges, split_pdf
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["tools"])


class MergeRequest(BaseModel):
    file_ids: list[str] = Field(min_length=2, max_length=20)


class SplitRequest(BaseModel):
    file_id: str
    mode: Literal["ranges", "each"]
    ranges: str | None = Field(default=None, max_length=200)


class CompressRequest(BaseModel):
    file_id: str
    level: Literal["low", "recommended", "strong"] = "recommended"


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


@router.post("/split-pdf", response_model=JobInfo, status_code=202)
def split_pdf_route(
    body: SplitRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    if source.kind != "pdf":
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a PDF.", 400)

    total = source.pages or 0
    if body.mode == "each":
        ranges = [(n, n) for n in range(1, total + 1)]
    else:
        if not body.ranges or not body.ranges.strip():
            raise AppError("invalid_range", "Enter at least one page or range, for example 1-3, 5.", 400)
        ranges = parse_ranges(body.ranges, total)

    input_path = storage.data_path("uploads", source.id)

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            kind, _count = split_pdf(input_path, ranges, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results",
            out_id,
            name="pages.pdf" if kind == "pdf" else "split.zip",
            size=out_path.stat().st_size,
            kind=kind,
        )

    return job_to_info(jobs.submit("split-pdf", work))


@router.post("/compress-pdf", response_model=JobInfo, status_code=202)
def compress_pdf_route(
    body: CompressRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    if source.kind != "pdf":
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a PDF.", 400)

    input_path = storage.data_path("uploads", source.id)
    original_size = input_path.stat().st_size
    out_name = f"{Path(source.name).stem}-compressed.pdf"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            new_size = compress_pdf(input_path, out_path, body.level)
            if new_size >= original_size:
                raise AppError(
                    "already_optimised",
                    "This PDF is already well optimised, so we couldn't make it smaller. "
                    "Try the Maximum level, or keep the original.",
                    422,
                )
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=new_size, kind="pdf", pages=source.pages
        )

    return job_to_info(jobs.submit("compress-pdf", work))