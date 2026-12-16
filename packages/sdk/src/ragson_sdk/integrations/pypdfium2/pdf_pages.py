# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
import struct
import threading
import zlib
from collections.abc import Generator
from contextlib import contextmanager
from typing import override

from pypdfium2 import PdfDocument, PdfiumError

from ragson_sdk.conversion.errors import UnreadablePdfError
from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.core.blocking import BlockingPool, run_blocking

# A PDF point is 1/72 inch, so this draws 144 dots per inch.
PIXELS_PER_POINT = 2
RGB_CHANNELS = 3
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
PNG_BIT_DEPTH = 8
PNG_RGB_COLOR_TYPE = 2
UNFILTERED_ROW = b"\x00"

# PDFium keeps global state and is not thread-safe.
_pdfium_lock = threading.Lock()


@contextmanager
def _opened(content: bytes) -> Generator[PdfDocument, None, None]:
    with _pdfium_lock:
        try:
            document = PdfDocument(content)
        except PdfiumError as error:
            raise UnreadablePdfError(reason=str(error)) from error
        try:
            yield document
        finally:
            document.close()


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


def _page_png(content: bytes, page_index: int) -> bytes:
    with _opened(content) as document:
        bitmap = document[page_index].render(scale=PIXELS_PER_POINT, rev_byteorder=True)
        row_bytes = bitmap.width * RGB_CHANNELS
        pixels = bytes(bitmap.buffer)
        rows = [
            pixels[start : start + row_bytes]
            for start in range(0, bitmap.stride * bitmap.height, bitmap.stride)
        ]
        width, height = bitmap.width, bitmap.height
    return _png(width, height, rows)


class PdfiumPages(PdfPages):
    @override
    async def count(self, content: bytes) -> int:
        return await run_blocking(BlockingPool.FILES_AND_CPU, _page_count, content)

    @override
    async def png_image(self, content: bytes, page_index: int) -> bytes:
        return await run_blocking(BlockingPool.LONG_JOB, _page_png, content, page_index)
