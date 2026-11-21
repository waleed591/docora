import threading
import time

import pytest

from app.core.errors import AppError
from app.jobs.manager import JobManager, JobStatus
from app.storage.local import StoredFile


def finished() -> StoredFile:
    return StoredFile("0" * 32, "result.pdf", 1, "pdf", None, 0.0)


def wait_until_done(manager: JobManager, job_ids: list[str]) -> None:
    deadline = time.time() + 10
    while time.time() < deadline:
        if all(manager.get(job_id).status == JobStatus.SUCCEEDED for job_id in job_ids):
            return
        time.sleep(0.02)
    raise AssertionError("jobs did not finish in time")


def test_manager_refuses_work_when_too_many_jobs_are_pending():
    manager = JobManager(workers=1, max_pending=2)
    release = threading.Event()

    def slow() -> StoredFile:
        release.wait(10)
        return finished()

    try:
        first = manager.submit("test", slow)
        second = manager.submit("test", slow)

        with pytest.raises(AppError) as refused:
            manager.submit("test", slow)
        assert refused.value.code == "server_busy"
        assert refused.value.status_code == 503
        assert refused.value.headers["Retry-After"] == "30"

        release.set()
        wait_until_done(manager, [first.id, second.id])
        third = manager.submit("test", finished)  # there is room again
        wait_until_done(manager, [third.id])
    finally:
        release.set()
        manager.shutdown()