from fastapi import APIRouter, Depends

from app.core.errors import AppError
from app.deps import get_storage
from app.engines.office_info import office_facts
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/tools", tags=["office"])

OFFICE_KINDS = {"docx", "xlsx", "pptx"}


@router.get("/office-info/{file_id}")
def office_info(file_id: str, storage: LocalStorage = Depends(get_storage)) -> dict:
    """Facts read from inside an uploaded Word, Excel or PowerPoint file."""
    stored = storage.get("uploads", file_id)
    if stored.kind not in OFFICE_KINDS:
        raise AppError("wrong_file_type", f"\u201c{stored.name}\u201d is not a Word, Excel or PowerPoint file.", 400)
    facts = office_facts(storage.data_path("uploads", stored.id), stored.kind)
    return {"kind": stored.kind, "facts": [{"label": label, "value": value} for label, value in facts]}