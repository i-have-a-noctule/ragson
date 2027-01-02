# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
"""Which pages of a PDF hold a picture that a question can ask about.

Catches:
- a logo that counts as a figure, so an image question asks about nothing
- a scan cut into strips that no longer counts as a scan
- a page with no text and no picture that counts as a scan
- a figure inside a scaled form that is measured at the wrong size
- one damaged page that hides the pictures of a whole PDF
- a PDF with a huge page that takes all the memory of the server
"""

import struct
from ctypes import c_ushort
from io import BytesIO

import pytest
from pypdfium2 import PdfBitmap, PdfDocument, PdfImage, PdfMatrix, PdfPage
from pypdfium2.raw import (
    FPDFPage_InsertObject,
    FPDFPageObj_NewTextObj,
    FPDFPageObj_Transform,
    FPDFText_SetText,
)

from ragson_sdk.conversion.page_counting import PictureKind
from ragson_sdk.integrations.pypdfium2.pdf_pages import PdfiumPages

PAGE_SIDE = 400
TEXT = "The quarterly results of the north region."


def write_text(document: PdfDocument, page: PdfPage) -> None:
    text = FPDFPageObj_NewTextObj(document, b"Helvetica", 12)
    encoded = (TEXT + "\0").encode("utf-16-le")
    FPDFText_SetText(text, (c_ushort * (len(encoded) // 2)).from_buffer_copy(encoded))
    FPDFPageObj_Transform(text, 1, 0, 0, 1, 20, 350)
    FPDFPage_InsertObject(page, text)


def draw_picture(
    document: PdfDocument, page: PdfPage, *, width: int, height: int, bottom: int = 0
) -> None:
    image = PdfImage.new(document)
    image.set_bitmap(PdfBitmap.new_native(4, 4, 2))
    image.set_matrix(PdfMatrix().scale(width, height).translate(0, bottom))
    page.insert_obj(image)


async def test_only_scans_and_large_figures_hold_a_picture():
    document = PdfDocument.new()
    text_page, figure_page, scan_page, strips_page, logo_page, _empty_page = (
        document.new_page(PAGE_SIDE, PAGE_SIDE) for _ in range(6)
    )
    write_text(document, text_page)
    text_page.gen_content()
    write_text(document, figure_page)
    draw_picture(document, figure_page, width=200, height=100)
    draw_picture(document, scan_page, width=PAGE_SIDE, height=PAGE_SIDE)
    draw_picture(document, strips_page, width=PAGE_SIDE, height=15)
    draw_picture(document, strips_page, width=PAGE_SIDE, height=15, bottom=15)
    write_text(document, logo_page)
    draw_picture(document, logo_page, width=20, height=20)
    figure_page.gen_content()
    scan_page.gen_content()
    strips_page.gen_content()
    logo_page.gen_content()
    content = BytesIO()
    document.save(content)

    found = await PdfiumPages().picture_pages(content.getvalue())

    assert [(page.page_index, page.kind) for page in found] == [
        (1, PictureKind.FIGURE),
        (2, PictureKind.SCANNED_PAGE),
        (3, PictureKind.SCANNED_PAGE),
    ]


@pytest.mark.parametrize(
    ("page_size", "drawn_size"),
    [((10_000, 5_000), (6325, 3163)), ((1_000_000, 0.5), (10_000, 1))],
)
async def test_a_huge_page_is_drawn_smaller(
    page_size: tuple[float, float], drawn_size: tuple[int, int]
):
    document = PdfDocument.new()
    document.new_page(*page_size)
    content = BytesIO()
    document.save(content)

    png = await PdfiumPages().png_image(content.getvalue(), 0)

    assert struct.unpack(">II", png[16:24]) == drawn_size


def saved(document: PdfDocument) -> bytes:
    content = BytesIO()
    document.save(content)
    return content.getvalue()


def scan(page_count: int) -> PdfDocument:
    document = PdfDocument.new()
    for _ in range(page_count):
        page = document.new_page(PAGE_SIDE, PAGE_SIDE)
        draw_picture(document, page, width=PAGE_SIDE, height=PAGE_SIDE)
        page.gen_content()
    return document


def scan_in_forms(*scales: float) -> PdfDocument:
    """One page for each scale, with a full-page picture in a form of that scale."""
    source = PdfDocument(saved(scan(page_count=1)))
    document = PdfDocument.new()
    picture = source.page_as_xobject(0, document)
    for scale in scales:
        page = document.new_page(PAGE_SIDE, PAGE_SIDE)
        form = picture.as_pageobject()
        form.set_matrix(PdfMatrix().scale(scale, scale))
        page.insert_obj(form)
        page.gen_content()
    return document


async def test_a_picture_in_a_scaled_form_counts_at_its_size_on_the_page():
    pages = await PdfiumPages().picture_pages(saved(scan_in_forms(0.05, 0.5)))

    assert [page.page_index for page in pages] == [1]


async def test_a_damaged_page_does_not_hide_the_others():
    # The first page points to an object that does not exist.
    damaged = saved(scan(page_count=2)).replace(b"/Kids[ 4 0 R", b"/Kids[99 0 R")

    pages = await PdfiumPages().picture_pages(damaged)

    assert [page.page_index for page in pages] == [1]
