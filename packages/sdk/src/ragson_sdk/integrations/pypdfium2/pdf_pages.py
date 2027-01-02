# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
import hashlib
import math
import struct
import threading
import zlib
from collections.abc import Generator
from contextlib import closing, contextmanager
from typing import override

from pypdfium2 import PdfDocument, PdfiumError, PdfObject, PdfPage
from pypdfium2.raw import FPDF_PAGEOBJ_IMAGE

from ragson_sdk.conversion.errors import UnreadablePdfError
from ragson_sdk.conversion.page_counting import PdfPages, PictureKind, PicturePage
from ragson_sdk.core.blocking import BlockingPool, run_blocking

# A PDF point is 1/72 inch, so this draws 144 dots per inch.
PIXELS_PER_POINT = 2
# A PDF can declare a page of any size, and each pixel takes memory. An A1 page fits.
MAXIMUM_PAGE_PIXELS = 20_000_000
# A long, thin page rounds up to one pixel across, so its length needs its own limit.
MAXIMUM_SIDE_PIXELS = 10_000
RGB_CHANNELS = 3
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
PNG_BIT_DEPTH = 8
PNG_RGB_COLOR_TYPE = 2
UNFILTERED_ROW = b"\x00"
# A scan can hold a stamp or a page number as text.
MINIMUM_TEXT_CHARACTERS = 20
# A smaller picture is a logo or an icon, which answers no question.
MINIMUM_PICTURE_SHARE = 0.05

# PDFium keeps global state and is not thread-safe.
_pdfium_lock = threading.Lock()


@contextmanager
def _opened(content: bytes) -> Generator[PdfDocument, None, None]:
    with _pdfium_lock:
        try:
            with closing(PdfDocument(content)) as document:
                yield document
        except PdfiumError as error:
            raise UnreadablePdfError(reason=str(error)) from error


def _png_chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def _png(width: int, height: int, rgb_rows: list[bytes]) -> bytes:
    header = struct.pack(">IIBBBBB", width, height, PNG_BIT_DEPTH, PNG_RGB_COLOR_TYPE, 0, 0, 0)
    pixels = b"".join(UNFILTERED_ROW + row for row in rgb_rows)
    return b"".join(
        (
            PNG_SIGNATURE,
            _png_chunk(b"IHDR", header),
            _png_chunk(b"IDAT", zlib.compress(pixels)),
            _png_chunk(b"IEND", b""),
        )
    )


def _page_count(content: bytes) -> int:
    with _opened(content) as document:
        return len(document)


def _drawing_scale(page: PdfPage) -> float:
    width, height = page.get_size()
    has_usable_size = all(math.isfinite(side) and side > 0 for side in (width, height))
    if not has_usable_size:
        raise UnreadablePdfError(reason=f"a page is {width} by {height} points")
    return min(
        PIXELS_PER_POINT,
        math.sqrt(MAXIMUM_PAGE_PIXELS / (width * height)),
        MAXIMUM_SIDE_PIXELS / max(width, height),
    )


def _page_png(content: bytes, page_index: int) -> bytes:
    with _opened(content) as document:
        page = document[page_index]
        bitmap = page.render(
            # The library infers int from its default, and accepts any number.
            scale=_drawing_scale(page),  # pyright: ignore[reportArgumentType]
            rev_byteorder=True,
        )
        row_bytes = bitmap.width * RGB_CHANNELS
        pixels = bytes(bitmap.buffer)
        rows = [
            pixels[start : start + row_bytes]
            for start in range(0, bitmap.stride * bitmap.height, bitmap.stride)
        ]
        width, height = bitmap.width, bitmap.height
    return _png(width, height, rows)


def _area_on_page(image: PdfObject) -> float:
    """A form can scale what it holds, and PDFium measures the image inside its own form."""
    bounds = image.get_bounds()
    container = image.container
    while container is not None:
        bounds = container.get_matrix().on_rect(*bounds)
        container = container.container
    left, bottom, right, top = bounds
    return (right - left) * (top - bottom)


def _picture_kind(page: PdfPage) -> PictureKind | None:
    width, height = page.get_size()
    minimum_area = MINIMUM_PICTURE_SHARE * width * height
    areas = [_area_on_page(image) for image in page.get_objects(filter=[FPDF_PAGEOBJ_IMAGE])]
    has_text = page.get_textpage().count_chars() >= MINIMUM_TEXT_CHARACTERS
    # A scanner can cut one page into strips, so the pictures of a page with no text count together.
    if not has_text:
        return PictureKind.SCANNED_PAGE if sum(areas) >= minimum_area else None
    return PictureKind.FIGURE if max(areas, default=0) >= minimum_area else None


def _picture_kind_or_none(document: PdfDocument, page_index: int) -> PictureKind | None:
    try:
        return _picture_kind(document[page_index])
    except PdfiumError:
        # One damaged page does not hide the pictures of the others.
        return None


def _picture_pages(content: bytes) -> tuple[PicturePage, ...]:
    with _opened(content) as document:
        kinds = [_picture_kind_or_none(document, page_index) for page_index in range(len(document))]
    return tuple(
        PicturePage(page_index=page_index, kind=kind)
        for page_index, kind in enumerate(kinds)
        if kind is not None
    )


class PdfiumPages(PdfPages):
    def __init__(self) -> None:
        # Finding pictures reads every page, and a form asks again for each model that a user picks.
        self._picture_pages_by_digest: dict[str, tuple[PicturePage, ...]] = {}

    @override
    async def count(self, content: bytes) -> int:
        return await run_blocking(BlockingPool.FILES_AND_CPU, _page_count, content)

    @override
    async def png_image(self, content: bytes, page_index: int) -> bytes:
        return await run_blocking(BlockingPool.LONG_JOB, _page_png, content, page_index)

    @override
    async def picture_pages(self, content: bytes) -> tuple[PicturePage, ...]:
        digest = hashlib.sha256(content).hexdigest()
        if digest not in self._picture_pages_by_digest:
            self._picture_pages_by_digest[digest] = await run_blocking(
                BlockingPool.LONG_JOB, _picture_pages, content
            )
        return self._picture_pages_by_digest[digest]
