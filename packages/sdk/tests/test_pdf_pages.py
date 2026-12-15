import struct

import pytest

from ragson_sdk.conversion.errors import UnreadablePdfError
from ragson_sdk.conversion.page_counting import page_count_of
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.integrations.pypdfium2.pdf_pages import PNG_SIGNATURE, PdfiumPages
from ragson_sdk.testing.conversion import blank_pdf


async def test_a_scan_without_text_has_its_pages_counted():
    pages = PdfiumPages()

    assert await page_count_of(blank_pdf(pages=3), DocumentFormat.PDF, pages) == 3
    assert await page_count_of(b"pixels", DocumentFormat.IMAGE, pages) == 1
    assert await page_count_of(b"words", DocumentFormat.DOCX, pages) is None


async def test_a_page_is_drawn_as_a_png_of_its_size():
    image = await PdfiumPages().png_image(blank_pdf(pages=2), 1)

    width, height = struct.unpack(">II", image[16:24])
    assert image.startswith(PNG_SIGNATURE)
    assert (width, height) == (288, 144)


async def test_a_broken_pdf_is_a_conversion_error():
    with pytest.raises(UnreadablePdfError):
        await PdfiumPages().count(b"not a pdf")
