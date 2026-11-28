from pathlib import Path
from typing import Annotated, Literal, Union

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.pdf_tools import _pdf_source
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.edit_pdf import (
    BoxObject,
    EditObject,
    LineObject,
    PathObject,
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

MAX_TOTAL_POINTS = 50_000

PageNo = Annotated[int, Field(ge=1, le=100000)]
Coord = Annotated[float, Field(ge=-1000, le=100000)]  # points from the left or top of the page as displayed
Colour = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Stroke = Annotated[float, Field(ge=0.5, le=40)]
Extent = Annotated[float, Field(ge=0.5, le=100000)]


class TextIn(BaseModel):
    type: Literal["text"]
    page: PageNo
    x: Coord
    y: Coord
    text: str = Field(max_length=5000)
    size: float = Field(ge=4, le=200)
    color: Colour
    bold: bool = False
    italic: bool = False
    underline: bool = False
    align: Literal["left", "center", "right"] = "left"


class LineIn(BaseModel):
    type: Literal["line", "arrow"]
    page: PageNo
    x1: Coord
    y1: Coord
    x2: Coord
    y2: Coord
    color: Colour
    width: Stroke


class BoxIn(BaseModel):
    type: Literal["rect", "ellipse"]
    page: PageNo
    x: Coord
    y: Coord
    w: Extent
    h: Extent
    color: Colour
    width: Stroke
    fill: Colour | None = None


class FreehandIn(BaseModel):
    type: Literal["freehand"]
    page: PageNo
    points: list[tuple[Coord, Coord]] = Field(min_length=2, max_length=2000)
    color: Colour
    width: Stroke


EditObjectIn = Annotated[Union[TextIn, LineIn, BoxIn, FreehandIn], Field(discriminator="type")]


class EditRequest(BaseModel):
    file_id: str
    objects: list[EditObjectIn] = Field(min_length=1, max_length=500)


@router.post("/edit-pdf", response_model=JobInfo, status_code=202)
def edit_pdf_route(
    body: EditRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0

    objects: list[EditObject] = []
    points = 0
    for item in body.objects:
        if item.page > total:
            raise AppError("invalid_page", f"This document has {total} pages, so there is no page {item.page}.", 400)

        if isinstance(item, TextIn):
            text = normalize_text(item.text)
            if not text.strip():
                continue  # a text box with nothing in it adds nothing
            check_text(text)
            objects.append(
                TextObject(
                    item.page, item.x, item.y, text, item.size, hex_to_rgb(item.color),
                    bold=item.bold, italic=item.italic, underline=item.underline, align=item.align,
                )
            )
        elif isinstance(item, LineIn):
            objects.append(
                LineObject(
                    page=item.page, x1=item.x1, y1=item.y1, x2=item.x2, y2=item.y2,
                    color=hex_to_rgb(item.color), width=item.width, arrow=item.type == "arrow",
                )
            )
        elif isinstance(item, BoxIn):
            objects.append(
                BoxObject(
                    kind=item.type, page=item.page, x=item.x, y=item.y, w=item.w, h=item.h,
                    color=hex_to_rgb(item.color), width=item.width,
                    fill=hex_to_rgb(item.fill) if item.fill else None,
                )
            )
        else:
            points += len(item.points)
            objects.append(
                PathObject(
                    page=item.page, points=tuple((px, py) for px, py in item.points),
                    color=hex_to_rgb(item.color), width=item.width,
                )
            )

    if points > MAX_TOTAL_POINTS:
        raise AppError(
            "too_many_points",
            "The drawings are too detailed to save. Remove some strokes or draw them more simply.",
            400,
        )
    if not objects:
        raise AppError("nothing_to_save", "Add some text or drawings before saving.", 400)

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