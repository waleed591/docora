from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import Field

from app.api.pdf_tools import PageNumbersRequest, WatermarkRequest, _pdf_source
from app.api.tools import IMAGE_KINDS, ImagesToPdfRequest
from app.core.errors import AppError
from app.deps import get_storage
from app.engines.pdf_edit import add_page_numbers, add_watermark, ensure_latin_text
from app.engines.previews import preview_image_page_png, preview_page_png
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/tools", tags=["previews"])


class WatermarkPreviewRequest(WatermarkRequest):
    page: int = Field(default=1, ge=1, le=100000)


class PageNumbersPreviewRequest(PageNumbersRequest):
    page: int = Field(default=1, ge=1, le=100000)


class ImagesToPdfPreviewRequest(ImagesToPdfRequest):
    index: int = Field(default=0, ge=0, le=19)  # which of the images to show


def _check_page(page: int, total: int | None) -> int:
    if page > (total or 0):
        raise AppError("invalid_page", f"This document has {total} pages, so there is no page {page}.", 400)
    return total or 0


@router.post("/watermark-pdf/preview")
def watermark_preview(body: WatermarkPreviewRequest, storage: LocalStorage = Depends(get_storage)) -> Response:
    """One page as it will look with the watermark, drawn by the code that makes the real file."""
    source = _pdf_source(storage, body.file_id)
    _check_page(body.page, source.pages)
    text = " ".join(body.text.split())
    if not text:
        raise AppError("invalid_text", "Enter the watermark text.", 400)
    ensure_latin_text(text)

    png = preview_page_png(
        storage.data_path("uploads", source.id),
        body.page,
        lambda i, o: add_watermark(i, o, text, body.layout, body.size, body.color, body.opacity),
    )
    return Response(content=png, media_type="image/png")


@router.post("/page-numbers/preview")
def page_numbers_preview(body: PageNumbersPreviewRequest, storage: LocalStorage = Depends(get_storage)) -> Response:
    """One page as it will look with page numbers, with the number it will really get."""
    source = _pdf_source(storage, body.file_id)
    total = _check_page(body.page, source.pages)

    png = preview_page_png(
        storage.data_path("uploads", source.id),
        body.page,
        lambda i, o: add_page_numbers(
            i,
            o,
            body.position,
            body.format,
            body.start,
            body.skip_first,
            preview_index=body.page - 1,
            preview_total=total,
        ),
    )
    return Response(content=png, media_type="image/png")


@router.post("/images-to-pdf/preview")
def images_to_pdf_preview(body: ImagesToPdfPreviewRequest, storage: LocalStorage = Depends(get_storage)) -> Response:
    """One image on its page, laid out by the code that builds the real PDF."""
    if body.index >= len(body.file_ids):
        raise AppError("invalid_image", "That image isn't in the list.", 400)
    stored = storage.get("uploads", body.file_ids[body.index])
    if stored.kind not in IMAGE_KINDS:
        raise AppError("wrong_file_type", f"\u201c{stored.name}\u201d is not a JPG, PNG or WebP image.", 400)

    rotation = body.rotations[body.index] if body.rotations else 0
    png = preview_image_page_png(
        storage.data_path("uploads", stored.id), body.page_size, body.orientation, body.margin, rotation
    )
    return Response(content=png, media_type="image/png")