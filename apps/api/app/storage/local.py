import json
import os
import re
import time
import uuid
from dataclasses import asdict, dataclass
from pathlib import Path

from app.core.errors import AppError

ID_RE = re.compile(r"^[0-9a-f]{32}$")
AREAS = ("uploads", "results", "locked")


@dataclass
class StoredFile:
    id: str
    name: str
    size: int
    kind: str
    pages: int | None
    created_at: float


class LocalStorage:
    """Temporary file storage on local disk.

    Files are addressed only by random hex IDs, so user input can never
    build a path. A later R2/S3 backend can implement the same methods.
    """

    def __init__(self, root: Path, ttl_seconds: int) -> None:
        self.root = Path(root).resolve()
        self.ttl_seconds = ttl_seconds
        for area in AREAS:
            (self.root / area).mkdir(parents=True, exist_ok=True)

    @staticmethod
    def new_id() -> str:
        return uuid.uuid4().hex

    def _check(self, area: str, file_id: str) -> None:
        if area not in AREAS or not ID_RE.match(file_id):
            raise AppError("file_not_found", "File not found. It may have expired.", 404)

    def data_path(self, area: str, file_id: str) -> Path:
        self._check(area, file_id)
        return self.root / area / f"{file_id}.bin"

    def _meta_path(self, area: str, file_id: str) -> Path:
        self._check(area, file_id)
        return self.root / area / f"{file_id}.json"

    def commit(
        self,
        area: str,
        file_id: str,
        *,
        name: str,
        size: int,
        kind: str,
        pages: int | None = None,
    ) -> StoredFile:
        """Record metadata. A file is only visible once committed."""
        stored = StoredFile(file_id, name, size, kind, pages, time.time())
        self._meta_path(area, file_id).write_text(json.dumps(asdict(stored)), encoding="utf-8")
        return stored

    def get(self, area: str, file_id: str) -> StoredFile:
        meta = self._meta_path(area, file_id)
        data = self.data_path(area, file_id)
        if not meta.exists() or not data.exists():
            raise AppError("file_not_found", "File not found. It may have expired.", 404)
        return StoredFile(**json.loads(meta.read_text(encoding="utf-8")))

    def delete(self, area: str, file_id: str) -> None:
        self.data_path(area, file_id).unlink(missing_ok=True)
        self._meta_path(area, file_id).unlink(missing_ok=True)

    def used_bytes(self) -> int:
        """Total size of everything currently held in temporary storage."""
        total = 0
        for area in AREAS:
            try:
                with os.scandir(self.root / area) as entries:
                    for entry in entries:
                        try:
                            if entry.is_file():
                                total += entry.stat().st_size
                        except OSError:
                            continue  # removed while we were counting
            except OSError:
                continue
        return total

    def cleanup_expired(self) -> int:
        """Delete every file older than the TTL. Returns how many were removed."""
        cutoff = time.time() - self.ttl_seconds
        removed = 0
        for area in AREAS:
            for path in (self.root / area).iterdir():
                try:
                    if path.is_file() and path.stat().st_mtime < cutoff:
                        path.unlink()
                        removed += 1
                except OSError:
                    continue  # file in use or already gone; try again next sweep
        return removed