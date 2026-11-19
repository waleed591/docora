from pathlib import Path
from typing import Callable, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.pdf_edit import (
    add_page_numbers,
    add_watermark,
    check_full_order,
    ensure_latin_text,
    parse_page_order,
    protect_pdf,
    read_metadata,
    rotate_pdf,
    select_pages,
    unlock_pdf,
    write_metadata,
)
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["pdf-tools"])

Position = Literal["bottom-left", "bottom-center", "bottom-right", "top-left", "top-center", "top-right"]


class RotateRequest(BaseModel):
    file_id: str
    angle: Literal[90, 180, 270]
    pages: str | None = Field(default=None, max_length=200)


class PagesRequest(BaseModel):
    file_id: str
    pages: str = Field(min_length=1, max_length=200)


class ReorderRequest(BaseModel):
    file_id: str
    order: str = Field(min_length=1, max_length=5000)


class PageNumbersRequest(BaseModel):
    file_id: str
    position: Position = "bottom-center"
    format: Literal["number", "page_n", "page_n_of_total", "n_of_total"] = "page_n_of_total"
    start: int = Field(default=1, ge=1, le=9999)
    skip_first: bool = False


class WatermarkRequest(BaseModel):
    file_id: str
    text: str = Field(min_length=1, max_length=60)
    layout: Literal["diagonal", "horizontal"] = "diagonal"
    size: Literal["small", "medium", "large"] = "medium"
    color: Literal["grey", "red", "blue"] = "grey"
    opacity: int = Field(default=30, ge=10, le=100)


class ProtectRequest(BaseModel):
    file_id: str
    password: str = Field(min_length=4, max_length=128)


class UnlockRequest(BaseModel):
    file_id: str
    password: str = Field(default="", max_length=128)


class MetadataFields(BaseModel):
    title: str = Field(default="", max_length=500)
    author: str = Field(default="", max_length=500)
    subject: str = Field(default="", max_length=500)
    keywords: str = Field(default="", max_length=500)


class MetadataRequest(MetadataFields):
    file_id: str


def _pdf_source(storage: LocalStorage, file_id: str) -> StoredFile:
    source = storage.get("uploads", file_id)
    if source.kind != "pdf":
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a PDF.", 400)
    return source


def _submit(
    tool: str,
    storage: LocalStorage,
    jobs: JobManager,
    source: StoredFile,
    area: str,
    suffix: str,
    build: Callable[[Path, Path], None],
    pages: int | None = None,
) -> JobInfo:
    input_path = storage.data_path(area, source.id)
    name = f"{Path(source.name).stem or 'document'}-{suffix}.pdf"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            build(input_path, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=name, size=out_path.stat().st_size, kind="pdf", pages=pages
        )

    return job_to_info(jobs.submit(tool, work))


@router.post("/rotate-pdf", response_model=JobInfo, status_code=202)
def rotate_route(
    body: RotateRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    selected = None
    if body.pages and body.pages.strip():
        selected = parse_page_order(body.pages, source.pages or 0)
    angle = body.angle
    return _submit(
        "rotate-pdf", storage, jobs, source, "uploads", "rotated",
        lambda i, o: rotate_pdf(i, o, angle, selected),
        pages=source.pages,
    )


@router.post("/delete-pages", response_model=JobInfo, status_code=202)
def delete_pages_route(
    body: PagesRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0
    doomed = set(parse_page_order(body.pages, total))
    keep = [n for n in range(1, total + 1) if n not in doomed]
    if not keep:
        raise AppError("no_pages_left", "That would delete every page. Keep at least one.", 400)
    return _submit(
        "delete-pages", storage, jobs, source, "uploads", "edited",
        lambda i, o: select_pages(i, o, keep),
        pages=len(keep),
    )


@router.post("/extract-pages", response_model=JobInfo, status_code=202)
def extract_pages_route(
    body: PagesRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    keep = sorted(set(parse_page_order(body.pages, source.pages or 0)))
    return _submit(
        "extract-pages", storage, jobs, source, "uploads", "extract",
        lambda i, o: select_pages(i, o, keep),
        pages=len(keep),
    )


@router.post("/reorder-pages", response_model=JobInfo, status_code=202)
def reorder_pages_route(
    body: ReorderRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0
    order = parse_page_order(body.order, total)
    check_full_order(order, total)
    return _submit(
        "reorder-pages", storage, jobs, source, "uploads", "reordered",
        lambda i, o: select_pages(i, o, order),
        pages=total,
    )


@router.post("/page-numbers", response_model=JobInfo, status_code=202)
def page_numbers_route(
    body: PageNumbersRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    return _submit(
        "page-numbers", storage, jobs, source, "uploads", "numbered",
        lambda i, o: add_page_numbers(i, o, body.position, body.format, body.start, body.skip_first),
        pages=source.pages,
    )


@router.post("/watermark-pdf", response_model=JobInfo, status_code=202)
def watermark_route(
    body: WatermarkRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    text = " ".join(body.text.split())
    if not text:
        raise AppError("invalid_text", "Enter the watermark text.", 400)
    ensure_latin_text(text)
    return _submit(
        "watermark-pdf", storage, jobs, source, "uploads", "watermarked",
        lambda i, o: add_watermark(i, o, text, body.layout, body.size, body.color, body.opacity),
        pages=source.pages,
    )


@router.post("/protect-pdf", response_model=JobInfo, status_code=202)
def protect_route(
    body: ProtectRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    password = body.password
    return _submit(
        "protect-pdf", storage, jobs, source, "uploads", "protected",
        lambda i, o: protect_pdf(i, o, password),
        pages=source.pages,
    )


@router.post("/unlock-pdf", response_model=JobInfo, status_code=202)
def unlock_route(
    body: UnlockRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = storage.get("locked", body.file_id)
    password = body.password
    max_pages = settings.max_pdf_pages
    return _submit(
        "unlock-pdf", storage, jobs, source, "locked", "unlocked",
        lambda i, o: unlock_pdf(i, o, password, max_pages),
    )


@router.get("/pdf-metadata/{file_id}", response_model=MetadataFields)
def read_metadata_route(file_id: str, storage: LocalStorage = Depends(get_storage)) -> dict[str, str]:
    source = _pdf_source(storage, file_id)
    return read_metadata(storage.data_path("uploads", source.id))


@router.post("/pdf-metadata", response_model=JobInfo, status_code=202)
def write_metadata_route(
    body: MetadataRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    fields = {
        "title": body.title.strip(),
        "author": body.author.strip(),
        "subject": body.subject.strip(),
        "keywords": body.keywords.strip(),
    }
    return _submit(
        "pdf-metadata", storage, jobs, source, "uploads", "updated",
        lambda i, o: write_metadata(i, o, fields),
        pages=source.pages,
    )