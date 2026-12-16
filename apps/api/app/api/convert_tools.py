from pathlib import Path
from typing import Callable, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.pdf_tools import _pdf_source
from app.api.tools import IMAGE_KINDS
from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.background import remove_background
from app.engines.pdf_convert import (
    pdf_to_docx,
    pdf_to_pptx,
    pdf_to_xlsx,
    validate_docx,
    validate_pptx,
    validate_xlsx,
)
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["convert"])

MAX_CONVERT_PAGES = 100


class ConvertRequest(BaseModel):
    file_id: str


class ExcelRequest(BaseModel):
    file_id: str
    look_without_lines: bool = False
    convert_numbers: bool = True


class PowerPointRequest(BaseModel):
    file_id: str
    mode: Literal["pictures", "text"] = "pictures"
    dpi: Literal[100, 150, 200] = 150


class BackgroundRequest(BaseModel):
    file_id: str
    mode: Literal["solid", "photo"] = "photo"
    tolerance: int = Field(default=15, ge=1, le=100)


def _model_path(settings: Settings) -> Path:
    raw = getattr(settings, "bg_model_path", None)
    path = Path(raw) if raw else None
    if path is None or not path.is_file():
        raise AppError(
            "model_missing",
            "Photo mode needs a background-removal model on the server, and it isn't installed. Use Solid colour mode, or ask the person running this site to install it.",
            503,
        )
    return path


def _submit(
    jobs: JobManager,
    storage: LocalStorage,
    tool: str,
    source: StoredFile,
    suffix: str,
    kind: str,
    build: Callable[[Path, Path], None],
) -> JobInfo:
    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}{suffix}"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            build(input_path, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=out_name, size=out_path.stat().st_size, kind=kind, pages=None)

    return job_to_info(jobs.submit(tool, work))


def _pdf(storage: LocalStorage, file_id: str) -> StoredFile:
    source = _pdf_source(storage, file_id)
    if (source.pages or 0) > MAX_CONVERT_PAGES:
        raise AppError(
            "too_many_pages_for_convert",
            f"This PDF has {source.pages} pages. This converter handles up to {MAX_CONVERT_PAGES} at a time. Use Split PDF first.",
            400,
        )
    return source


@router.post("/pdf-to-word", response_model=JobInfo, status_code=202)
def pdf_to_word_route(
    body: ConvertRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf(storage, body.file_id)

    def build(src: Path, out: Path) -> None:
        pdf_to_docx(src, out)
        validate_docx(out)

    return _submit(jobs, storage, "pdf-to-word", source, ".docx", "docx", build)


@router.post("/pdf-to-excel", response_model=JobInfo, status_code=202)
def pdf_to_excel_route(
    body: ExcelRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf(storage, body.file_id)

    def build(src: Path, out: Path) -> None:
        pdf_to_xlsx(src, out, body.look_without_lines, body.convert_numbers)
        validate_xlsx(out)

    return _submit(jobs, storage, "pdf-to-excel", source, ".xlsx", "xlsx", build)


@router.post("/pdf-to-powerpoint", response_model=JobInfo, status_code=202)
def pdf_to_powerpoint_route(
    body: PowerPointRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf(storage, body.file_id)

    def build(src: Path, out: Path) -> None:
        pdf_to_pptx(src, out, body.mode, body.dpi)
        validate_pptx(out, source.pages or 0)

    return _submit(jobs, storage, "pdf-to-powerpoint", source, ".pptx", "pptx", build)


@router.post("/remove-background", response_model=JobInfo, status_code=202)
def remove_background_route(
    body: BackgroundRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    if source.kind not in IMAGE_KINDS:
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a JPG, PNG or WebP image.", 400)
    model = _model_path(settings) if body.mode == "photo" else None

    def build(src: Path, out: Path) -> None:
        remove_background(src, out, body.mode, body.tolerance, model)

    return _submit(jobs, storage, "remove-background", source, "-no-background.png", "png", build)