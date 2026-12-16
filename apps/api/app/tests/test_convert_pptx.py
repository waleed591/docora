from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from app.tests.test_convert_word import converted, start_convert
from app.tests.test_result_text import text_pdf

PDF = text_pdf(["Hello world"], ["Second page"])


def test_pictures_mode_makes_one_picture_slide_per_page_with_notes(client, tmp_path):
    presentation = Presentation(str(converted(client, tmp_path, "pdf-to-powerpoint", PDF, ".pptx")))
    assert len(presentation.slides) == 2
    for slide in presentation.slides:
        assert any(shape.shape_type == MSO_SHAPE_TYPE.PICTURE for shape in slide.shapes)
    assert "Hello world" in presentation.slides[0].notes_slide.notes_text_frame.text


def test_text_mode_makes_text_boxes_and_no_pictures(client, tmp_path):
    presentation = Presentation(str(converted(client, tmp_path, "pdf-to-powerpoint", PDF, ".pptx", mode="text")))
    first = presentation.slides[0]
    assert "Hello world" in [shape.text_frame.text for shape in first.shapes if shape.has_text_frame]
    assert not any(shape.shape_type == MSO_SHAPE_TYPE.PICTURE for shape in first.shapes)


def test_the_slide_has_the_shape_of_the_page(client, tmp_path):
    presentation = Presentation(str(converted(client, tmp_path, "pdf-to-powerpoint", PDF, ".pptx")))
    assert abs(presentation.slide_width - presentation.slide_height) <= 2  # the page is square


def test_bad_values_are_rejected(client):
    for bad in ({"mode": "fancy"}, {"dpi": 120}):
        assert start_convert(client, "pdf-to-powerpoint", PDF, **bad).status_code == 422, bad