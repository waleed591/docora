import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import files, image_tools, job_routes, ocr_tools, office_tools, pdf_tools, tools
from app.config import get_settings
from app.core.errors import AppError
from app.deps import get_job_manager, get_storage

settings = get_settings()
logger = logging.getLogger("docora")


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Periodically delete expired files and forget old jobs."""
    storage = get_storage()
    jobs = get_job_manager()

    async def sweep_forever() -> None:
        while True:
            try:
                await asyncio.to_thread(storage.cleanup_expired)
                jobs.prune(settings.file_ttl_minutes * 60)
            except Exception:
                logger.exception("Cleanup sweep failed")
            await asyncio.sleep(300)

    task = asyncio.create_task(sweep_forever())
    yield
    task.cancel()


app = FastAPI(title=f"{settings.app_name} API", version="0.6.0", docs_url="/docs", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


app.include_router(files.router)
app.include_router(tools.router)
app.include_router(pdf_tools.router)
app.include_router(ocr_tools.router)
app.include_router(office_tools.router)
app.include_router(image_tools.router)
app.include_router(job_routes.router)


@app.get("/health", tags=["system"])
def health() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.environment,
        "ai_provider": settings.ai_provider,
    }