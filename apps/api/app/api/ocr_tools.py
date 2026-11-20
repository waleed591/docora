from pathlib import Path

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage, get_tesseract
from app.engines.ocr import LANGUAGE_NAMES, Tesseract, image_to_text, make_searchable_pdf
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["ocr"])

IMAGE_KINDS = {"png", "jpeg", "webp"}
LANGUAGE_PATTERN = r"^[A-Za-z_]+(\+[A-Za-z_]+){0,2}$"  # codes only, so nothing can be mistaken for an option


class OcrPdfRequest(BaseModel):
    file_id: str
    language: str = Field(default="eng", pattern=LANGUAGE_PATTERN, max_length=40)
    skip_text: bool = True


class ImageToTextRequest(BaseModel):
    file_id: str
    language: str = Field(default="eng", pattern=LANGUAGE_PATTERN, max_length=40)


@router.get("/ocr-languages")
def ocr_languages(tesseract: Tesseract = Depends(get_tesseract)) -> dict:
    return {
        "languages": [
            {"code": code, "name": LANGUAGE_NAMES.get(code, code)} for code in tesseract.languages()
        ]
    }


@router.post("/ocr-pdf", response_model=JobInfo, status_code=202)
def ocr_pdf_route(
    body: OcrPdfRequest,
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
    tesseract: Tesseract = Depends(get_tesseract),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    if source.kind != "pdf":
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a PDF.", 400)
    if (source.pages or 0) > settings.ocr_max_pages:
        raise AppError(
            "too_many_pages_for_ocr",
            f"Text recognition is limited to {settings.ocr_max_pages} pages at a time. "
            f"This PDF has {source.pages}. Use Split PDF or Extract pages first.",
            400,
        )
    language = tesseract.validate_language(body.language)

    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}-searchable.pdf"
    skip_text = body.skip_text
    dpi = settings.ocr_dpi

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            make_searchable_pdf(tesseract, input_path, out_path, language, dpi, skip_text)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=source.pages
        )

    return job_to_info(jobs.submit("ocr-pdf", work))


@router.post("/image-to-text", response_model=JobInfo, status_code=202)
def image_to_text_route(
    body: ImageToTextRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
    tesseract: Tesseract = Depends(get_tesseract),
) -> JobInfo:
    source = storage.get("uploads", body.file_id)
    if source.kind not in IMAGE_KINDS:
        raise AppError("wrong_file_type", f"\u201c{source.name}\u201d is not a JPG, PNG or WebP image.", 400)
    language = tesseract.validate_language(body.language)

    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'text'}.txt"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            image_to_text(tesseract, input_path, out_path, language)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=out_name, size=out_path.stat().st_size, kind="txt")

    return job_to_info(jobs.submit("image-to-text", work))