import tempfile
from pathlib import Path
from typing import Annotated, Literal, Union

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator, model_validator

from app.api.pdf_tools import _pdf_source
from app.api.tools import IMAGE_KINDS
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.annotate import MarkupObject, NoteObject, clean_comment, min_annotation_counts
from app.engines.edit_pdf import (
    BoxObject,
    EditObject,
    ImageObject,
    LineObject,
    PathObject,
    ReplaceTextObject,
    TextObject,
    apply_edits,
    check_text,
    hex_to_rgb,
    normalize_text,
    replace_text_spans,
    validate_output,
)
from app.engines.pdf_edit import ensure_latin_text
from app.engines.protect_edit import protect_in_place, validate_protection
from app.engines.redact import redact_in_place, validate_redactions
from app.engines.stamps import NumbersSpec, WatermarkSpec, stamp_pdf
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["edit"])

MAX_TOTAL_POINTS = 50_000
MAX_IMAGE_OBJECTS = 50
MAX_IMAGE_FILES = 20
MAX_ANNOTATIONS = 200
MAX_REDACT_PAGES = 50
MAX_REDACT_RECTS = 1000
MAX_CROP = 0.9
MAX_REPLACE_TEXTS = 200

PageNo = Annotated[int, Field(ge=1, le=100000)]
Coord = Annotated[float, Field(ge=-1000, le=100000)]
Colour = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Stroke = Annotated[float, Field(ge=0.5, le=40)]
Extent = Annotated[float, Field(ge=0.5, le=100000)]


def _check_rects(rects: list[tuple[float, float, float, float]]) -> list[tuple[float, float, float, float]]:
    for x0, y0, x1, y1 in rects:
        if x1 - x0 < 0.5 or y1 - y0 < 0.5:
            raise ValueError("each rectangle must be at least 0.5 points wide and tall, with x1 > x0 and y1 > y0")
    return rects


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
    font: Literal["helvetica", "times", "courier"] = "helvetica"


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


class ImageIn(BaseModel):
    type: Literal["image"]
    page: PageNo
    x: Coord
    y: Coord
    w: Annotated[float, Field(ge=1, le=100000)]
    h: Annotated[float, Field(ge=1, le=100000)]
    rotation: float = Field(default=0, ge=-360, le=360)
    file_id: str = Field(min_length=1, max_length=64)
    crop: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)

    @field_validator("crop")
    @classmethod
    def crop_is_sensible(cls, crop: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
        left, top, right, bottom = crop
        limit = MAX_CROP + 1e-9
        if min(crop) < 0 or max(crop) > limit or left + right > limit or top + bottom > limit:
            raise ValueError("crop must remove between 0 and 90% from each side, and at most 90% along either direction")
        return crop


class MarkupIn(BaseModel):
    type: Literal["highlight", "underline", "strikeout"]
    page: PageNo
    color: Colour
    rects: list[tuple[Coord, Coord, Coord, Coord]] = Field(min_length=1, max_length=100)
    comment: str = Field(default="", max_length=2000)

    @field_validator("rects")
    @classmethod
    def rects_have_area(cls, rects: list[tuple[float, float, float, float]]) -> list[tuple[float, float, float, float]]:
        return _check_rects(rects)


class NoteIn(BaseModel):
    type: Literal["note"]
    page: PageNo
    x: Coord
    y: Coord
    text: str = Field(max_length=2000)
    color: Colour


class RedactIn(BaseModel):
    type: Literal["redact"]
    page: PageNo
    rects: list[tuple[Coord, Coord, Coord, Coord]] = Field(min_length=1, max_length=100)

    @field_validator("rects")
    @classmethod
    def rects_have_area(cls, rects: list[tuple[float, float, float, float]]) -> list[tuple[float, float, float, float]]:
        return _check_rects(rects)


class ReplaceTextIn(BaseModel):
    """Replace text within a rectangle, optionally overriding its styling."""

    type: Literal["replaceText"]
    page: PageNo
    rect: tuple[Coord, Coord, Coord, Coord]
    text: str = Field(max_length=5000)
    dx: float = Field(default=0.0, ge=-10000, le=10000)
    dy: float = Field(default=0.0, ge=-10000, le=10000)
    size: float | None = Field(default=None, ge=4, le=200)
    color: Colour | None = None
    font: Literal["helvetica", "times", "courier"] | None = None
    bold: bool = False
    italic: bool = False
    underline: bool = False
    align: Literal["left", "center", "right"] = "left"

    @field_validator("rect")
    @classmethod
    def rect_has_area(cls, rect: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
        return _check_rects([rect])[0]


EditObjectIn = Annotated[
    Union[TextIn, LineIn, BoxIn, FreehandIn, ImageIn, MarkupIn, NoteIn, RedactIn, ReplaceTextIn],
    Field(discriminator="type"),
]


class WatermarkIn(BaseModel):
    text: str = Field(min_length=1, max_length=60)
    layout: Literal["diagonal", "horizontal"] = "diagonal"
    size: Literal["small", "medium", "large"] = "medium"
    color: Literal["grey", "red", "blue"] = "grey"
    opacity: int = Field(default=30, ge=10, le=100)


class PageNumbersIn(BaseModel):
    position: Literal["bottom-left", "bottom-center", "bottom-right", "top-left", "top-center", "top-right"] = "bottom-center"
    format: Literal["number", "page_n", "page_n_of_total", "n_of_total"] = "number"
    start: int = Field(default=1, ge=1, le=9999)
    skip_first: bool = False


class EditRequest(BaseModel):
    file_id: str
    objects: list[EditObjectIn] = Field(default_factory=list, max_length=500)
    watermark: WatermarkIn | None = None
    page_numbers: PageNumbersIn | None = None
    password: str | None = Field(default=None, min_length=4, max_length=128, repr=False)

    @model_validator(mode="after")
    def something_to_save(self) -> "EditRequest":
        if not self.objects and self.watermark is None and self.page_numbers is None and self.password is None:
            raise ValueError("send at least one object, a watermark, page numbers or a password")
        return self


@router.post("/edit-pdf", response_model=JobInfo, status_code=202)
def edit_pdf_route(
    body: EditRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0

    password = body.password
    if password is not None and (not password.strip() or any(ord(ch) < 32 or ord(ch) == 127 for ch in password)):
        raise AppError(
            "invalid_password",
            "Choose a password that isn't blank and has no unusual control characters.",
            400,
        )

    images_in = [item for item in body.objects if isinstance(item, ImageIn)]
    image_ids = list(dict.fromkeys(item.file_id for item in images_in))
    if len(images_in) > MAX_IMAGE_OBJECTS or len(image_ids) > MAX_IMAGE_FILES:
        raise AppError(
            "too_many_images",
            f"You can place up to {MAX_IMAGE_OBJECTS} images, made from at most {MAX_IMAGE_FILES} different image files.",
            400,
        )
    stored_images = {file_id: storage.get("uploads", file_id) for file_id in image_ids}
    for stored in stored_images.values():
        if stored.kind not in IMAGE_KINDS:
            raise AppError("wrong_file_type", f"\u201c{stored.name}\u201d is not a JPG, PNG or WebP image.", 400)

    watermark: WatermarkSpec | None = None
    if body.watermark is not None:
        watermark_text = " ".join(body.watermark.text.split())
        if not watermark_text:
            raise AppError("invalid_text", "Enter the watermark text.", 400)
        ensure_latin_text(watermark_text)
        watermark = WatermarkSpec(
            watermark_text, body.watermark.layout, body.watermark.size, body.watermark.color, body.watermark.opacity
        )
    numbers: NumbersSpec | None = None
    if body.page_numbers is not None:
        numbers = NumbersSpec(
            body.page_numbers.position, body.page_numbers.format, body.page_numbers.start, body.page_numbers.skip_first
        )
    stamping = watermark is not None or numbers is not None

    objects: list[EditObject] = []
    redactions: dict[int, list[tuple[float, float, float, float]]] = {}
    replace_texts: list[ReplaceTextObject] = []
    points = 0
    for item in body.objects:
        if item.page > total:
            raise AppError("invalid_page", f"This document has {total} pages, so there is no page {item.page}.", 400)

        if isinstance(item, ReplaceTextIn):
            text = normalize_text(item.text)
            if not text.strip():
                continue  # an empty replacement deletes nothing — use redaction instead
            check_text(text)
            replace_texts.append(
                ReplaceTextObject(
                    page=item.page,
                    rect=tuple(item.rect),
                    text=text,
                    dx=item.dx,
                    dy=item.dy,
                    size=item.size,
                    color=hex_to_rgb(item.color) if item.color else None,
                    font=item.font,
                    bold=item.bold,
                    italic=item.italic,
                    underline=item.underline,
                    align=item.align,
                )
            )
        elif isinstance(item, TextIn):
            text = normalize_text(item.text)
            if not text.strip():
                continue
            check_text(text)
            objects.append(
                TextObject(
                    item.page, item.x, item.y, text, item.size, hex_to_rgb(item.color),
                    bold=item.bold, italic=item.italic, underline=item.underline, align=item.align, font=item.font,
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
        elif isinstance(item, ImageIn):
            stored = stored_images[item.file_id]
            objects.append(
                ImageObject(
                    page=item.page, x=item.x, y=item.y, w=item.w, h=item.h, rotation=item.rotation,
                    path=storage.data_path("uploads", stored.id), crop=item.crop, photo=stored.kind == "jpeg",
                )
            )
        elif isinstance(item, MarkupIn):
            objects.append(
                MarkupObject(
                    kind=item.type, page=item.page, rects=tuple((r[0], r[1], r[2], r[3]) for r in item.rects),
                    color=hex_to_rgb(item.color), comment=clean_comment(item.comment),
                )
            )
        elif isinstance(item, NoteIn):
            note = clean_comment(item.text)
            if not note.strip():
                continue
            objects.append(NoteObject(page=item.page, x=item.x, y=item.y, text=note, color=hex_to_rgb(item.color)))
        elif isinstance(item, RedactIn):
            redactions.setdefault(item.page, []).extend((r[0], r[1], r[2], r[3]) for r in item.rects)
        else:
            points += len(item.points)
            objects.append(
                PathObject(
                    page=item.page, points=tuple((px, py) for px, py in item.points),
                    color=hex_to_rgb(item.color), width=item.width,
                )
            )

    annotations = [obj for obj in objects if isinstance(obj, (MarkupObject, NoteObject))]
    if len(annotations) > MAX_ANNOTATIONS:
        raise AppError("too_many_annotations", f"You can add up to {MAX_ANNOTATIONS} annotations at a time.", 400)
    if len(replace_texts) > MAX_REPLACE_TEXTS:
        raise AppError("too_many_replacements", f"You can replace up to {MAX_REPLACE_TEXTS} text items at a time.", 400)
    if len(redactions) > MAX_REDACT_PAGES or sum(len(rects) for rects in redactions.values()) > MAX_REDACT_RECTS:
        raise AppError(
            "too_many_redactions",
            f"You can redact up to {MAX_REDACT_PAGES} pages and {MAX_REDACT_RECTS} areas at a time.",
            400,
        )
    if points > MAX_TOTAL_POINTS:
        raise AppError(
            "too_many_points",
            "The drawings are too detailed to save. Remove some strokes or draw them more simply.",
            400,
        )
    if not objects and not redactions and not replace_texts and not stamping and password is None:
        raise AppError(
            "nothing_to_save",
            "Add some text, drawings, images, annotations, redactions, text replacements, stamps or a password before saving.",
            400,
        )

    input_path = storage.data_path("uploads", source.id)
    out_name = f"{Path(source.name).stem or 'document'}-edited.pdf"
    # A redacted page loses its text layer and the annotations become pictures,
    # so annotations on redacted pages are not counted as surviving.
    surviving = [obj for obj in annotations if obj.page not in redactions]

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            with tempfile.TemporaryDirectory(prefix="docora-edit-", ignore_cleanup_errors=True) as scratch:
                base = input_path
                if stamping:
                    base = Path(scratch) / "stamped.pdf"
                    stamp_pdf(input_path, base, watermark, numbers)
                minimums = min_annotation_counts(base, surviving) if surviving else None
                edited = apply_edits(base, out_path, objects)
                if replace_texts:
                    # Replace-text runs on the post-apply_edits file: it reads the
                    # text layer (still the original) and inserts replacements
                    # using the original span's font/size/colour.
                    replaced_path = out_path.with_suffix(out_path.suffix + ".replacing")
                    try:
                        replace_pages = replace_text_spans(out_path, replaced_path, replace_texts)
                        replaced_path.replace(out_path)
                    finally:
                        replaced_path.unlink(missing_ok=True)
                    edited = sorted(set(edited) | set(replace_pages))
                if stamping:
                    edited = sorted(set(edited) | set(range(1, total + 1)))
                if redactions:
                    redact_in_place(out_path, redactions)  # covers everything added on those pages
                    edited = sorted(set(edited) | set(redactions))
                validate_output(out_path, total, edited, minimums)
                if redactions:
                    validate_redactions(out_path, sorted(redactions))
                if password is not None:
                    protect_in_place(out_path, password)
                    validate_protection(out_path, password, total)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit(
            "results", out_id, name=out_name, size=out_path.stat().st_size, kind="pdf", pages=total
        )

    return job_to_info(jobs.submit("edit-pdf", work))