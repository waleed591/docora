import base64
import io
import time

from PIL import Image
from pypdf import PdfReader


def png(size=(300, 150)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (30, 140, 90)).save(buffer, "PNG")
    return buffer.getvalue()


def upload(client, data: bytes, name: str = "a.png", mime: str = "image/png") -> dict:
    response = client.post("/api/uploads", files={"file": (name, data, mime)})
    assert response.status_code == 201, response.text
    return response.json()


def page_sizes(client, **payload) -> list[tuple[float, float]]:
    started = client.post("/api/tools/images-to-pdf", json=payload)
    assert started.status_code == 202, started.text
    job_id = started.json()["id"]
    deadline = time.time() + 20
    while time.time() < deadline:
        job = client.get(f"/api/jobs/{job_id}").json()
        if job["status"] in ("succeeded", "failed"):
            assert job["status"] == "succeeded", job
            reader = PdfReader(io.BytesIO(client.get(job["download_url"]).content))
            return [(float(p.mediabox.width), float(p.mediabox.height)) for p in reader.pages]
        time.sleep(0.05)
    raise AssertionError("job did not finish in time")


def ratio(size: tuple[float, float]) -> float:
    return size[0] / size[1]


def test_rotating_an_image_turns_its_page(client):
    image = upload(client, png((300, 150)))
    (size,) = page_sizes(client, file_ids=[image["id"]], rotations=[90])
    assert abs(ratio(size) - 0.5) < 0.02  # 300 x 150 turned a quarter is 150 x 300


def test_portrait_can_be_forced_for_a_wide_image(client):
    image = upload(client, png((400, 200)))
    (size,) = page_sizes(client, file_ids=[image["id"]], page_size="a4", orientation="portrait")
    assert abs(ratio(size) - 595 / 842) < 0.01


def test_letter_pages_follow_the_image_by_default(client):
    image = upload(client, png((400, 200)))
    (size,) = page_sizes(client, file_ids=[image["id"]], page_size="letter")
    assert abs(ratio(size) - 1650 / 1275) < 0.01  # landscape letter


def test_a_margin_adds_a_border_when_the_page_matches_the_image(client):
    image = upload(client, png((300, 150)))
    (plain,) = page_sizes(client, file_ids=[image["id"]])
    (bordered,) = page_sizes(client, file_ids=[image["id"]], margin="large")
    assert abs(ratio(plain) - 2.0) < 0.02
    assert abs(ratio(bordered) - 600 / 450) < 0.02  # 300 x 150 plus a 150-pixel border all round


def test_rotations_must_match_the_number_of_images(client):
    image = upload(client, png())
    response = client.post("/api/tools/images-to-pdf", json={"file_ids": [image["id"]], "rotations": [0, 90]})
    assert response.status_code == 422


def test_unknown_layout_options_are_rejected(client):
    image = upload(client, png())
    for extra in ({"orientation": "diagonal"}, {"margin": "huge"}, {"page_size": "a3"}):
        response = client.post("/api/tools/images-to-pdf", json={"file_ids": [image["id"]], **extra})
        assert response.status_code == 422, extra


def test_the_layout_preview_is_a_png_of_the_real_page(client):
    image = upload(client, png((400, 200)))
    response = client.post(
        "/api/tools/images-to-pdf/preview",
        json={"file_ids": [image["id"]], "page_size": "a4", "index": 0},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    width, height = Image.open(io.BytesIO(response.content)).size
    assert abs(width / height - 1754 / 1240) < 0.02  # landscape A4


def test_the_layout_preview_refuses_bad_requests(client):
    image = upload(client, png())
    pdf_bytes = base64.b64decode(
        "JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovUHJvZHVjZXIgKHB5cGRmKQo+PgplbmRvYmoKMiAwIG9iago8PAovVHlwZSAvUGFnZXMKL0NvdW50IDEKL0tpZHMgWyA0IDAgUiBdCj4+CmVuZG9iagozIDAgb2JqCjw8Ci9UeXBlIC9DYXRhbG9nCi9QYWdlcyAyIDAgUgo+PgplbmRvYmoKNCAwIG9iago8PAovVHlwZSAvUGFnZQovUmVzb3VyY2VzIDw8Cj4+Ci9NZWRpYUJveCBbIDAuMCAwLjAgMjAwIDIwMCBdCi9QYXJlbnQgMiAwIFIKPj4KZW5kb2JqCnhyZWYKMCA1CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDAxNSAwMDAwMCBuIAowMDAwMDAwMDU0IDAwMDAwIG4gCjAwMDAwMDAxMTMgMDAwMDAgbiAKMDAwMDAwMDE2MiAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDUKL1Jvb3QgMyAwIFIKL0luZm8gMSAwIFIKPj4Kc3RhcnR4cmVmCjI1NgolJUVPRgo="
    )
    pdf = upload(client, pdf_bytes, "doc.pdf", "application/pdf")

    refused_pdf = client.post("/api/tools/images-to-pdf/preview", json={"file_ids": [pdf["id"]]})
    assert refused_pdf.status_code == 400
    assert refused_pdf.json()["error"]["code"] == "wrong_file_type"

    unknown = client.post("/api/tools/images-to-pdf/preview", json={"file_ids": ["0" * 32]})
    assert unknown.status_code == 404

    beyond = client.post("/api/tools/images-to-pdf/preview", json={"file_ids": [image["id"]], "index": 3})
    assert beyond.status_code == 400
    assert beyond.json()["error"]["code"] == "invalid_image"