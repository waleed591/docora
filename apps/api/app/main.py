import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import (
    assemble_tools,
    files,
    image_tools,
    job_routes,
    ocr_tools,
    office_info,
    office_tools,
    pdf_tools,
    preview_tools,
    result_text, edit_tools, flatten_tools, ai_tools, extract_tools, convert_tools, table_tools, account_routes, repair_tools, job_reuse,
    tools,
)
from app.config import get_settings
from app.core.errors import AppError
from app.core.middleware import BodySizeLimitMiddleware, RateLimitMiddleware, SecurityHeadersMiddleware
from app.deps import get_job_manager, get_rate_limiter, get_storage

settings = get_settings()
logger = logging.getLogger("docora")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Periodically delete expired files, forget old jobs and idle rate-limit entries."""
    storage = get_storage()
    jobs = get_job_manager()
    limiter = get_rate_limiter()

    async def sweep_forever() -> None:
        while True:
            try:
                await asyncio.to_thread(storage.cleanup_expired)
                jobs.prune(settings.file_ttl_minutes * 60)
                limiter.prune()
            except Exception:
                logger.exception("Cleanup sweep failed")
            await asyncio.sleep(300)

    task = asyncio.create_task(sweep_forever())
    yield
    task.cancel()


app = FastAPI(title=f"{settings.app_name} API", version="0.10.0", docs_url="/docs", lifespan=lifespan)


def _resolve(dependency):
    """Look a dependency up when a request arrives, so tests can swap it with dependency_overrides."""

    def call():
        return app.dependency_overrides.get(dependency, dependency)()

    return call


# The last middleware added is the outermost. CORS must be outermost so that even the error
# responses produced by the others (429, 413) carry the headers a browser needs to read them.
app.add_middleware(BodySizeLimitMiddleware, get_settings=_resolve(get_settings))
app.add_middleware(
    RateLimitMiddleware,
    get_settings=_resolve(get_settings),
    get_limiter=_resolve(get_rate_limiter),
)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
    expose_headers=["Retry-After"],
)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
        headers=exc.headers,
    )


app.include_router(files.router)
app.include_router(tools.router)
app.include_router(pdf_tools.router)
app.include_router(ocr_tools.router)
app.include_router(office_tools.router)
app.include_router(office_info.router)
app.include_router(image_tools.router)
app.include_router(assemble_tools.router)
app.include_router(preview_tools.router)
app.include_router(job_routes.router)
app.include_router(result_text.router)
app.include_router(edit_tools.router)
app.include_router(flatten_tools.router)
app.include_router(ai_tools.router)
app.include_router(extract_tools.router)
app.include_router(convert_tools.router)
app.include_router(table_tools.router)
app.include_router(account_routes.router)
app.include_router(repair_tools.router)
app.include_router(job_reuse.router)

@app.get("/health", tags=["system"])
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.environment,
        "ai_provider": settings.ai_provider,
    }