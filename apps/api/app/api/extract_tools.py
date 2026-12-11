from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.api.pdf_tools import _pdf_source
from app.core.errors import AppError
from app.deps import get_storage
from app.engines.compare import MAX_PAGES, compare_units, read_sentences
from app.engines.keyinfo import find_key_info
from app.engines.pdf_text import extract_page_text
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/tools", tags=["extract"])

MAX_EXTRACT_PAGES = 100


class KeyInfoRequest(BaseModel):
    file_id: str


class CompareRequest(BaseModel):
    file_id_a: str
    file_id_b: str


@router.post("/extract-key-info")
def extract_key_info_route(body: KeyInfoRequest, storage: LocalStorage = Depends(get_storage)) -> dict:
    """Finds the dates and currency amounts in a PDF. This runs on the server with pattern matching and sends nothing anywhere."""
    source = _pdf_source(storage, body.file_id)
    path = storage.data_path("uploads", source.id)
    total = source.pages or 0
    scanned = min(total, MAX_EXTRACT_PAGES)
    pages = []
    for number in range(1, scanned + 1):
        text, _ = extract_page_text(path, number)
        if text.strip():
            pages.append((number, text))
    if not pages:
        raise AppError(
            "no_text_found",
            "This PDF has no text to read. If it's a scan, run OCR PDF first, then try again.",
            422,
        )
    return {**find_key_info(pages), "pages_scanned": scanned, "pages_total": total, "truncated": total > MAX_EXTRACT_PAGES}


@router.post("/compare-pdfs")
def compare_pdfs_route(body: CompareRequest, storage: LocalStorage = Depends(get_storage)) -> dict:
    """Compares the text of two PDFs sentence by sentence. This runs on the server and sends nothing anywhere."""
    first = _pdf_source(storage, body.file_id_a)
    second = _pdf_source(storage, body.file_id_b)
    units_a, cut_a = read_sentences(storage.data_path("uploads", first.id), first.pages or 0)
    units_b, cut_b = read_sentences(storage.data_path("uploads", second.id), second.pages or 0)
    if not units_a or not units_b:
        raise AppError(
            "no_text_found",
            "One of these PDFs has no text to compare. If it's a scan, run OCR PDF on it first, then try again.",
            422,
        )
    return {
        **compare_units(units_a, units_b),
        "pages_a": first.pages or 0,
        "pages_b": second.pages or 0,
        "name_a": first.name,
        "name_b": second.name,
        "truncated": cut_a or cut_b,
        "max_pages": MAX_PAGES,
    }