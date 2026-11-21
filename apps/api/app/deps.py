from functools import lru_cache
from pathlib import Path

from app.config import get_settings
from app.core.ratelimit import RateLimiter
from app.engines.office import LibreOffice, find_libreoffice
from app.engines.ocr import Tesseract, find_tesseract
from app.jobs.manager import JobManager
from app.storage.local import LocalStorage


@lru_cache
def get_storage() -> LocalStorage:
    settings = get_settings()
    return LocalStorage(settings.data_dir, settings.file_ttl_minutes * 60)


@lru_cache
def get_job_manager() -> JobManager:
    return JobManager(max_pending=get_settings().max_pending_jobs)


@lru_cache
def get_rate_limiter() -> RateLimiter:
    return RateLimiter()


@lru_cache
def _tesseract_for(command: str, timeout_seconds: int) -> Tesseract:
    return Tesseract(command, timeout_seconds)


def get_tesseract() -> Tesseract:
    """Located on each request until found, so installing Tesseract later needs no restart."""
    settings = get_settings()
    return _tesseract_for(find_tesseract(settings.tesseract_cmd), settings.ocr_timeout_seconds)


@lru_cache
def _libreoffice_for(command: str, profile_dir: str, timeout_seconds: int) -> LibreOffice:
    return LibreOffice(command, Path(profile_dir), timeout_seconds)


def get_libreoffice() -> LibreOffice:
    """Located on each request until found. The profile lives beside the data folder, outside the cleanup sweep."""
    settings = get_settings()
    profile_dir = str(Path(settings.data_dir).resolve() / "lo-profile")
    return _libreoffice_for(find_libreoffice(settings.libreoffice_cmd), profile_dir, settings.office_timeout_seconds)