import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from enum import Enum
from typing import Callable

from app.core.errors import AppError
from app.storage.local import StoredFile

logger = logging.getLogger("docora.jobs")


class JobStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    SUCCEEDED = "succeeded"
    FAILED = "failed"


@dataclass
class Job:
    id: str
    tool: str
    status: JobStatus
    created_at: float
    finished_at: float | None = None
    error_code: str | None = None
    error_message: str | None = None
    result_file_id: str | None = None
    result_name: str | None = None


class JobManager:
    """Runs processing in background threads and tracks honest job status.

    This in-process version needs no extra infrastructure. A Redis/RQ
    implementation can replace it later without changing the API routes.
    """

    def __init__(self, workers: int = 2, max_pending: int = 50) -> None:
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="job")
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._max_pending = max_pending

    def submit(self, tool: str, work: Callable[[], StoredFile]) -> Job:
        with self._lock:
            pending = sum(1 for j in self._jobs.values() if j.status in (JobStatus.QUEUED, JobStatus.RUNNING))
            if pending >= self._max_pending:
                raise AppError(
                    "server_busy",
                    "The server is busy right now. Please try again in a minute.",
                    503,
                    {"Retry-After": "30"},
                )
            job = Job(id=uuid.uuid4().hex, tool=tool, status=JobStatus.QUEUED, created_at=time.time())
            self._jobs[job.id] = job
            snapshot = replace(job)
        self._pool.submit(self._run, job.id, work)
        return snapshot

    def get(self, job_id: str) -> Job:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                raise AppError("job_not_found", "Job not found. It may have expired.", 404)
            return replace(job)

    def _update(self, job_id: str, **changes: object) -> None:
        with self._lock:
            job = self._jobs[job_id]
            for key, value in changes.items():
                setattr(job, key, value)

    def _run(self, job_id: str, work: Callable[[], StoredFile]) -> None:
        self._update(job_id, status=JobStatus.RUNNING)
        try:
            result = work()
        except AppError as exc:
            self._update(
                job_id,
                status=JobStatus.FAILED,
                error_code=exc.code,
                error_message=exc.message,
                finished_at=time.time(),
            )
        except Exception:
            logger.exception("Job %s failed unexpectedly", job_id)
            self._update(
                job_id,
                status=JobStatus.FAILED,
                error_code="processing_failed",
                error_message="Something went wrong while processing your file. Please try again.",
                finished_at=time.time(),
            )
        else:
            self._update(
                job_id,
                status=JobStatus.SUCCEEDED,
                result_file_id=result.id,
                result_name=result.name,
                finished_at=time.time(),
            )

    def prune(self, max_age_seconds: float) -> None:
        """Forget finished jobs older than max_age_seconds."""
        cutoff = time.time() - max_age_seconds
        with self._lock:
            stale = [j for j, job in self._jobs.items() if job.finished_at and job.finished_at < cutoff]
            for job_id in stale:
                del self._jobs[job_id]

    def shutdown(self) -> None:
        self._pool.shutdown(wait=True)