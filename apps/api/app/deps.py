from functools import lru_cache

from app.config import get_settings
from app.jobs.manager import JobManager
from app.storage.local import LocalStorage


@lru_cache
def get_storage() -> LocalStorage:
    settings = get_settings()
    return LocalStorage(settings.data_dir, settings.file_ttl_minutes * 60)


@lru_cache
def get_job_manager() -> JobManager:
    return JobManager()