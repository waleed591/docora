import io
from pathlib import Path
from types import SimpleNamespace

import pytest
from PIL import Image, ImageDraw

from app.api.convert_tools import _model_path
from app.core.errors import AppError
from app.tests.test_edit_pdf import finish, pdf_of, upload


def png(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "PNG")
    return buffer.getvalue()


def remove(client, image: Image.Image, **extra):
    source = upload(client, png(image), "pic.png", "image/png")
    response = client.post("/api/tools/remove-background", json={"file_id": source["id"], "mode": "solid", **extra})
    assert response.status_code == 202, response.text
    return finish(client, response.json()["id"]), client


def result_image(client, job) -> Image.Image:
    assert job["status"] == "succeeded", job
    image = Image.open(io.BytesIO(client.get(job["download_url"]).content))
    assert image.mode == "RGBA"
    return image


def square() -> Image.Image:
    image = Image.new("RGB", (100, 100), "white")
    ImageDraw.Draw(image).rectangle((30, 30, 69, 69), fill=(255, 0, 0))
    return image


def test_a_solid_background_becomes_transparent(client):
    job, _ = remove(client, square(), tolerance=15)
    image = result_image(client, job)
    assert image.getpixel((2, 2))[3] < 10
    assert image.getpixel((50, 50))[3] > 245 and image.getpixel((50, 50))[:3] == (255, 0, 0)


def test_a_hole_that_the_edges_cannot_reach_is_kept(client):
    ring = Image.new("RGB", (100, 100), "white")
    ImageDraw.Draw(ring).rectangle((20, 20, 80, 80), outline="black", width=6)
    job, _ = remove(client, ring)
    image = result_image(client, job)
    assert image.getpixel((2, 2))[3] < 10
    assert image.getpixel((50, 50))[3] > 245  # white, but enclosed, so it stays


def test_a_picture_that_is_all_background_is_refused(client):
    job, _ = remove(client, Image.new("RGB", (60, 60), "white"))
    assert job["status"] == "failed" and job["error_code"] == "nothing_left"


def test_a_picture_with_no_plain_background_is_refused(client):
    checker = Image.new("RGB", (100, 100))
    checker.putdata([(255, 255, 255) if (i % 100 + i // 100) % 2 == 0 else (0, 0, 0) for i in range(10000)])
    job, _ = remove(client, checker, tolerance=15)
    assert job["status"] == "failed" and job["error_code"] == "background_not_found"


class FakeSession:
    def get_inputs(self):
        return [SimpleNamespace(name="input")]

    def run(self, outputs, feed):
        import numpy as np

        out = np.zeros((1, 1, 320, 320), dtype=np.float32)
        out[:, :, :, :160] = 1.0  # the left half is the subject
        return [out]


def test_photo_mode_uses_the_models_mask(client, monkeypatch):
    monkeypatch.setattr("app.api.convert_tools._model_path", lambda settings: Path("fake.onnx"))
    monkeypatch.setattr("app.engines.background.load_session", lambda path: FakeSession())
    monkeypatch.setattr("app.engines.background._sessions", {})
    job, _ = remove(client, Image.new("RGB", (100, 100), (120, 120, 120)), mode="photo")
    image = result_image(client, job)
    assert image.getpixel((10, 50))[3] > 240
    assert image.getpixel((90, 50))[3] < 15


def test_photo_mode_needs_the_model_file(tmp_path):
    for setting in (None, str(tmp_path / "missing.onnx")):
        with pytest.raises(AppError) as refused:
            _model_path(SimpleNamespace(bg_model_path=setting))
        assert refused.value.code == "model_missing"
    model = tmp_path / "model.onnx"
    model.write_bytes(b"x")
    assert _model_path(SimpleNamespace(bg_model_path=str(model))) == model


def test_other_files_and_unknown_ids_are_refused(client):
    pdf = upload(client, pdf_of([(100, 100, 0)]))
    refused = client.post("/api/tools/remove-background", json={"file_id": pdf["id"], "mode": "solid"})
    assert refused.status_code == 400 and refused.json()["error"]["code"] == "wrong_file_type"
    assert client.post("/api/tools/remove-background", json={"file_id": "0" * 32}).status_code == 404


def test_bad_values_are_rejected(client):
    source = upload(client, png(square()), "pic.png", "image/png")
    for bad in ({"tolerance": 0}, {"tolerance": 101}, {"mode": "magic"}):
        response = client.post("/api/tools/remove-background", json={"file_id": source["id"], **bad})
        assert response.status_code == 422, bad