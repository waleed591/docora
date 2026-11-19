from pydantic import BaseModel

from app.jobs.manager import Job


class FileInfo(BaseModel):
    id: str
    name: str
    size: int
    kind: str
    pages: int | None = None


class JobInfo(BaseModel):
    id: str
    tool: str
    status: str
    error_code: str | None = None
    error_message: str | None = None
    result_name: str | None = None
    result_size: int | None = None
    download_url: str | None = None


def job_to_info(job: Job) -> JobInfo:
    succeeded = job.status.value == "succeeded"
    return JobInfo(
        id=job.id,
        tool=job.tool,
        status=job.status.value,
        error_code=job.error_code,
        error_message=job.error_message,
        result_name=job.result_name,
        download_url=f"/api/jobs/{job.id}/download" if succeeded else None,
    )