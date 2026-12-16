from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central configuration, loaded from environment variables or apps/api/.env."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Docora"
    environment: str = "development"
    cors_origins: str = "http://localhost:3000"
    data_dir: Path = Path("./data")
    ai_provider: str = "mock"
    gemini_api_key: str | None = None
    gemini_model: str = ""
    gemini_timeout_seconds: int = 60
    ai_daily_call_limit: int = 200
    bg_model_path: str | None = None

    brevo_api_key: str | None = None
    mail_from_email: str = ""
    mail_from_name: str = "Docora"
    public_site_url: str = "http://localhost:3000"

    accounts_db_path: str = ""
    allow_registration: bool = True
    session_days: int = 30
    ai_user_daily_limit: int = 20
    ai_user_minute_limit: int = 5

    # Upload and processing limits
    max_upload_mb: int = 25
    max_pdf_pages: int = 500
    max_total_pages: int = 1000
    file_ttl_minutes: int = 60

    # Abuse protection
    rate_limit_enabled: bool = True
    rate_limit_multiplier: float = Field(default=1.0, gt=0, le=100)  # 0.5 is twice as strict, 2 is twice as generous
    trust_proxy_headers: bool = False  # only turn on behind a proxy you control
    max_pending_jobs: int = 50  # queued plus running, across all users
    max_storage_mb: int = 2048  # uploads are refused while temporary storage is above this

    # Text recognition (OCR)
    tesseract_cmd: str | None = None  # full path to tesseract.exe; auto-detected when blank
    ocr_max_pages: int = 20
    ocr_dpi: int = 200
    ocr_timeout_seconds: int = 120  # per page

    # Office conversion (LibreOffice)
    libreoffice_cmd: str | None = None  # full path to soffice.exe; auto-detected when blank
    office_timeout_seconds: int = 120

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()