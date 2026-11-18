import os
import time

import pytest

from app.core.errors import AppError
from app.storage.local import LocalStorage


def test_cleanup_removes_only_expired_files(tmp_path):
    storage = LocalStorage(tmp_path, ttl_seconds=60)

    old_id, new_id = storage.new_id(), storage.new_id()
    for file_id in (old_id, new_id):
        storage.data_path("uploads", file_id).write_bytes(b"data")
        storage.commit("uploads", file_id, name="x.pdf", size=4, kind="pdf")

    old_time = time.time() - 3600
    for suffix in (".bin", ".json"):
        os.utime(tmp_path / "uploads" / f"{old_id}{suffix}", (old_time, old_time))

    assert storage.cleanup_expired() == 2
    with pytest.raises(AppError):
        storage.get("uploads", old_id)
    assert storage.get("uploads", new_id).name == "x.pdf"


def test_invalid_ids_are_rejected(tmp_path):
    storage = LocalStorage(tmp_path, ttl_seconds=60)
    for bad in ("../x", "abc", "G" * 32, ""):
        with pytest.raises(AppError):
            storage.data_path("uploads", bad)