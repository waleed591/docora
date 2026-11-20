from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.errors import AppError
from app.deps import get_job_manager, get_storage
from app.engines.image_edit import compress_images, crop_image, oriented_size, resize_images
from app.engines.images import EXTENSIONS
from app.jobs.manager import JobManager
from app.schemas import JobInfo, job_to_info
from app.storage.local import LocalStorage, StoredFile

router = APIRouter(prefix="/api/tools", tags=["image-tools"])

IMAGE_KINDS = {"png", "jpeg", "webp"}


class CompressImagesRequest(BaseModel):
    file_ids: list[str] = Field(min_length=1, max_length=20)
    level: Literal["low", "recommended", "strong"] = "recommended"


class ResizeImagesRequest(BaseModel):
    file_ids: list[str] = Field(min_length=1, max_length=20)
    mode: Literal["percent", "width", "height", "exact"]
    percent: int | None = Field(default=None, ge=5, le=400)
    width: int | None = Field(default=None, ge=1, le=20000)
    height: int | None = Field(default=None, ge=1, le=20000)


class CropRequest(BaseModel):
    file_id: str
    x: int = Field(ge=0, le=100000)
    y: int = Field(ge=0, le=100000)
    width: int = Field(ge=1, le=100000)
    height: int = Field(ge=1, le=100000)


def _image_sources(storage: LocalStorage, file_ids: list[str]) -> list[StoredFile]:
    files = [storage.get("uploads", file_id) for file_id in file_ids]
    for f in files:
        if f.kind not in IMAGE_KINDS:
            raise AppError("wrong_file_type", f"\u201c{f.name}\u201d is not a JPG, PNG or WebP image.", 400)
    return files


@router.post("/compress-image", response_model=JobInfo, status_code=202)
def compress_image_route(
    body: CompressImagesRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    files = _image_sources(storage, body.file_ids)
    items = [(storage.data_path("uploads", f.id), f.name, f.kind) for f in files]
    level = body.level

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            kind, name = compress_images(items, level, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=name, size=out_path.stat().st_size, kind=kind)

    return job_to_info(jobs.submit("compress-image", work))


@router.post("/resize-image", response_model=JobInfo, status_code=202)
def resize_image_route(
    body: ResizeImagesRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    missing = (
        (body.mode == "percent" and body.percent is None)
        or (body.mode == "width" and body.width is None)
        or (body.mode == "height" and body.height is None)
        or (body.mode == "exact" and (body.width is None or body.height is None))
    )
    if missing:
        raise AppError("invalid_size", "Enter the size to resize to.", 400)

    files = _image_sources(storage, body.file_ids)
    items = [(storage.data_path("uploads", f.id), f.name, f.kind) for f in files]
    mode, percent, width, height = body.mode, body.percent, body.width, body.height

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            kind, name = resize_images(items, mode, percent, width, height, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=name, size=out_path.stat().st_size, kind=kind)

    return job_to_info(jobs.submit("resize-image", work))


@router.post("/crop-image", response_model=JobInfo, status_code=202)
def crop_image_route(
    body: CropRequest,
    storage: LocalStorage = Depends(get_storage),
    jobs: JobManager = Depends(get_job_manager),
) -> JobInfo:
    source = _image_sources(storage, [body.file_id])[0]
    input_path = storage.data_path("uploads", source.id)

    image_width, image_height = oriented_size(input_path)
    if body.x + body.width > image_width or body.y + body.height > image_height:
        raise AppError(
            "invalid_crop",
            f"The crop area must fit inside the image, which is {image_width} \u00d7 {image_height} pixels.",
            400,
        )

    kind = source.kind
    out_name = f"{Path(source.name).stem or 'image'}-cropped{EXTENSIONS[kind]}"
    x, y, width, height = body.x, body.y, body.width, body.height

    def work() -> StoredFile:
        out_id = storage.new_id()
        out_path = storage.data_path("results", out_id)
        try:
            crop_image(input_path, kind, x, y, width, height, out_path)
        except Exception:
            out_path.unlink(missing_ok=True)
            raise
        return storage.commit("results", out_id, name=out_name, size=out_path.stat().st_size, kind=kind)

    return job_to_info(jobs.submit("crop-image", work))