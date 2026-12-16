import re
import threading
from datetime import date
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.accounts.auth import CurrentUser, charge_ai_call, optional_user, require_account, require_verified
from app.api.pdf_tools import _pdf_source
from app.config import Settings, get_settings
from app.core.errors import AppError
from app.deps import get_storage
from app.engines.ai_provider import SENTENCES, get_provider
from app.engines.extraction import normalize
from app.engines.pdf_text import extract_page_text
from app.storage.local import LocalStorage

router = APIRouter(prefix="/api/tools/ai", tags=["ai"])

MAX_AI_PAGES = 50
MAX_CHARS = 60_000
MAX_HISTORY_TURNS = 6
MAX_TRANSLATE_PAGES = 10
MAX_TRANSLATE_CHARS = 15_000

LANGUAGES = {
    "en": "English", "es": "Spanish", "fr": "French", "de": "German", "it": "Italian", "pt": "Portuguese",
    "nl": "Dutch", "ar": "Arabic", "hi": "Hindi", "ur": "Urdu", "zh": "Chinese (Simplified)", "ja": "Japanese",
    "ko": "Korean", "ru": "Russian", "tr": "Turkish",
}
LanguageCode = Literal["en", "es", "fr", "de", "it", "pt", "nl", "ar", "hi", "ur", "zh", "ja", "ko", "ru", "tr"]

_calls: dict = {"day": None, "count": 0}
_calls_lock = threading.Lock()


def _check_daily_limit(limit: int) -> None:
    """The overall cap on calls to an outside AI service, across everyone. Each account also has its own allowance."""
    with _calls_lock:
        today = date.today()
        if _calls["day"] != today:
            _calls["day"] = today
            _calls["count"] = 0
        if _calls["count"] >= limit:
            raise AppError("ai_daily_limit", "The daily limit for AI requests has been reached. Please try again tomorrow.", 429)
        _calls["count"] += 1


def _charge(account: CurrentUser | None, settings: Settings) -> None:
    """Counts a call to an outside service against the person's allowance and the overall cap."""
    if account is not None:
        charge_ai_call(account, settings)
    _check_daily_limit(settings.ai_daily_call_limit)


def _read_pages(path: Path, total: int) -> tuple[list[tuple[int, str]], int, bool]:
    """The text of up to 50 pages, capped in total characters. Returns (pages with text, last page read, cut short)."""
    pages: list[tuple[int, str]] = []
    last_page = min(total, MAX_AI_PAGES)
    truncated = total > MAX_AI_PAGES
    used = 0
    read = 0
    for number in range(1, last_page + 1):
        text, cut = extract_page_text(path, number)
        read = number
        room = MAX_CHARS - used
        if cut or len(text) > room:
            truncated = True
            text = text[: max(room, 0)]
        if text.strip():
            pages.append((number, text))
            used += len(text)
        if used >= MAX_CHARS:
            truncated = truncated or number < last_page
            break
    return pages, read, truncated


def cited_pages(answer: str, valid: set[int]) -> list[int]:
    """The pages an answer cites in square brackets, like [p. 3] or [Page 4, p. 9], keeping only real ones."""
    found: set[int] = set()
    for group in re.findall(r"\[([^\]]*)\]", answer):
        for number in re.findall(r"\bp(?:p|age)?\.?\s*(\d+)", group, flags=re.IGNORECASE):
            if int(number) in valid:
                found.add(int(number))
    return sorted(found)


def _prepare(
    request: Request,
    user: CurrentUser | None,
    body_file_id: str,
    consent: bool,
    consent_provider: str | None,
    settings: Settings,
    storage: LocalStorage,
):
    provider = get_provider(settings.ai_provider, settings)
    # Text only leaves this server for an outside provider, and that needs an account.
    account = require_verified(require_account(request, user), settings) if provider.external else None
    if not consent or consent_provider != provider.name:
        raise AppError("consent_required", "Please agree to the document's text being sent first.", 400)
    source = _pdf_source(storage, body_file_id)
    total = source.pages or 0
    pages, read, truncated = _read_pages(storage.data_path("uploads", source.id), total)
    if not pages:
        raise AppError(
            "no_text_found",
            "This PDF has no text to read. If it's a scan, run OCR PDF first, then try again.",
            422,
        )
    return provider, account, pages, read, total, truncated


class SummarizeRequest(BaseModel):
    file_id: str
    length: Literal["short", "medium", "long"] = "medium"
    consent: bool = False
    consent_provider: str | None = None  # the provider the person agreed to, as shown by GET /info


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    file_id: str
    question: str = Field(min_length=1, max_length=1000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    consent: bool = False
    consent_provider: str | None = None


class ExtractRequest(BaseModel):
    file_id: str
    kind: Literal["invoice", "contract"]
    consent: bool = False
    consent_provider: str | None = None


class TranslateRequest(BaseModel):
    file_id: str
    target: LanguageCode
    first_page: int = Field(default=1, ge=1, le=100000)
    last_page: int | None = Field(default=None, ge=1, le=100000)
    consent: bool = False
    consent_provider: str | None = None


@router.get("/info")
def info(settings: Settings = Depends(get_settings)) -> dict:
    """Which provider is active, and whether the document's text leaves this server. The consent notice is built from this."""
    provider = get_provider(settings.ai_provider, settings)
    return {"provider": provider.name, "label": provider.label, "external": provider.external}


@router.post("/summarize")
def summarize_route(
    body: SummarizeRequest,
    request: Request,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    provider, account, pages, read, total, truncated = _prepare(
        request, user, body.file_id, body.consent, body.consent_provider, settings, storage
    )
    text = "\n".join(page_text for _, page_text in pages)
    if provider.external:
        _charge(account, settings)
    summary = provider.summarize(text, SENTENCES[body.length])
    return {
        "summary": summary,
        "provider": provider.name,
        "label": provider.label,
        "pages_used": read,
        "pages_total": total,
        "chars_sent": sum(len(page_text) for _, page_text in pages),
        "truncated": truncated,
    }


@router.post("/chat")
def chat_route(
    body: ChatRequest,
    request: Request,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """Answers one question about a PDF, citing pages. Stateless: the document text is read and sent again for every question."""
    question = body.question.strip()
    if not question:
        raise AppError("empty_question", "Type a question first.", 400)
    provider, account, pages, read, total, truncated = _prepare(
        request, user, body.file_id, body.consent, body.consent_provider, settings, storage
    )
    history = [(turn.role, turn.text) for turn in body.history[-MAX_HISTORY_TURNS:]]
    if provider.external:
        _charge(account, settings)
    answer = provider.answer(pages, question, history)
    return {
        "answer": answer,
        "cited_pages": cited_pages(answer, {number for number, _ in pages}),
        "provider": provider.name,
        "label": provider.label,
        "pages_used": read,
        "pages_total": total,
        "chars_sent": sum(len(page_text) for _, page_text in pages),
        "truncated": truncated,
    }


@router.post("/extract")
def extract_route(
    body: ExtractRequest,
    request: Request,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """Pulls the key fields out of an invoice or contract. Each value comes with its page, and missing fields are null."""
    provider, account, pages, read, total, truncated = _prepare(
        request, user, body.file_id, body.consent, body.consent_provider, settings, storage
    )
    if provider.external:
        _charge(account, settings)
    raw = provider.extract(pages, body.kind)
    result = normalize(body.kind, raw, {number for number, _ in pages})
    return {
        "kind": body.kind,
        **result,
        "provider": provider.name,
        "label": provider.label,
        "pages_used": read,
        "pages_total": total,
        "chars_sent": sum(len(page_text) for _, page_text in pages),
        "truncated": truncated,
    }


@router.post("/translate")
def translate_route(
    body: TranslateRequest,
    request: Request,
    user: CurrentUser | None = Depends(optional_user),
    settings: Settings = Depends(get_settings),
    storage: LocalStorage = Depends(get_storage),
) -> dict:
    """Translates up to 10 pages (and 15,000 characters) of a PDF. Needs a real AI provider: the built-in one can't translate."""
    provider = get_provider(settings.ai_provider, settings)
    if not provider.can_translate:
        raise AppError("translation_needs_ai", "Translation needs an AI service. Connect one in the server settings first.", 503)
    account = require_verified(require_account(request, user), settings) if provider.external else None
    if not body.consent or body.consent_provider != provider.name:
        raise AppError("consent_required", "Please agree to the document's text being sent first.", 400)
    source = _pdf_source(storage, body.file_id)
    total = source.pages or 0
    first = body.first_page
    if first > total or (body.last_page is not None and body.last_page < first):
        raise AppError("invalid_page", f"Choose pages within this document, which has {total}.", 400)
    wanted_last = min(body.last_page or total, total)
    last = min(wanted_last, first + MAX_TRANSLATE_PAGES - 1)
    truncated = wanted_last > last

    path = storage.data_path("uploads", source.id)
    pages: list[tuple[int, str]] = []
    used = 0
    for number in range(first, last + 1):
        text, cut = extract_page_text(path, number)
        room = MAX_TRANSLATE_CHARS - used
        if cut or len(text) > room:
            truncated = True
            text = text[: max(room, 0)]
        if text.strip():
            pages.append((number, text))
            used += len(text)
        if used >= MAX_TRANSLATE_CHARS:
            truncated = truncated or number < last
            last = number
            break
    if not pages:
        raise AppError(
            "no_text_found",
            "These pages have no text to translate. If it's a scan, run OCR PDF first, then try again.",
            422,
        )
    if provider.external:
        _charge(account, settings)
    text = "\n\n".join(f"[Page {number}]\n{page_text}" for number, page_text in pages)
    translation = provider.translate(text, LANGUAGES[body.target])
    return {
        "translation": translation,
        "target": body.target,
        "target_name": LANGUAGES[body.target],
        "provider": provider.name,
        "label": provider.label,
        "first_page": first,
        "last_page": last,
        "pages_total": total,
        "chars_sent": used,
        "truncated": truncated,
    }