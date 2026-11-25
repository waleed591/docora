from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.pdf_tools import _pdf_source
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.edit_pdf import (
    TextObject,
    apply_edits,
    check_text,
    hex_to_rgb,
    normalize_text,
    validate_output,
)
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["edit"])


class TextObjectInput(BaseModel):
    type: Literal["text"]
    page: int = Field(ge=1, le=100000)
    x: float = Field(ge=-1000, le=100000)  # points from the left of the page as displayed
    y: float = Field(ge=-1000, le=100000)  # points from the top of the page as displayed
    text: str = Field(max_length=5000)
    size: float = Field(ge=4, le=200)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    bold: bool = False


class EditRequest(BaseModel):
    file_id: str
    objects: list[TextObjectInput] = Field(min_length=1, max_length=500)


@router.post("/edit-pdf", response_model=JobInfo, status_code=202)
def edit_pdf_route(
    body: EditRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0

    objects: list[TextObject] = []
    for item in body.objects:
        if item.page > total:
            raise AppError("invalid_page", f"This document has {total} pages, so there is no page {item.page}.", 400)
        text = normalize_text(item.text)
        if not text.strip():
            continue  # a text box with nothing in it adds nothing
        check_text(text)
        objects.append(TextObject(item.page, item.x, item.y, text, item.size, hex_to_rgb(item.color), item.bold))

    if not objects:
        raise AppError("nothing_to_save", "Add some text before saving.", 400)

    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}-edited.pdf"

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            edited = apply_edits(input_path, out_path, objects)
            validate_output(out_path, total, edited)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=total
        )

    return job_to_info(jobs.submit("edit-pdf", work))