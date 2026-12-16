from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.pdf_tools import _pdf_source
from app.core.errors import AppError
from app.deps import get_storage
from app.engines.tables import MAX_PAGES, extract_tables
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/tools", tags=["tables"])


class TablesRequest(BaseModel):
    file_id: str
    first_page: int = Field(default=1, ge=1, le=100000)
    last_page: int | None = Field(default=None, ge=1, le=100000)
    look_without_lines: bool = False


@router.post("/extract-tables")
def extract_tables_route(body: TablesRequest, storage: LocalStorage = Depends(get_storage)) -> dict:
    """Finds tables in a PDF's text layer. Runs on the server and sends nothing anywhere."""
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0
    first = body.first_page
    if first > total or (body.last_page is not None and body.last_page < first):
        raise AppError("invalid_page", f"Choose pages within this document, which has {total}.", 400)
    wanted_last = min(body.last_page or total, total)
    last = min(wanted_last, first + MAX_PAGES - 1)
    result = extract_tables(storage.data_path("uploads", source.id), first, last, body.look_without_lines)
    if not result["tables"]:
        raise AppError(
            "no_tables_found",
            "No tables were found. Tables need ruled lines, or tick the option to also look for tables without lines. "
            "For a scan, run OCR PDF first.",
            422,
        )
    return {**result, "first_page": first, "last_page": last, "pages_total": total, "truncated": wanted_last > last}