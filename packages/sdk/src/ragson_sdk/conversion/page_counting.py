from abc import ABC, abstractmethod
from enum import StrEnum

from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel


class PictureKind(StrEnum):
    IMAGE_FILE = "image_file"
    SCANNED_PAGE = "scanned_page"
    FIGURE = "figure"


class PicturePage(FrozenModel):
    page_index: int
    kind: PictureKind


class PdfPages(ABC):
    """Reads the pages of a PDF without its text, so it works on a scan too."""

    @abstractmethod
    async def count(self, content: bytes) -> int: ...

    @abstractmethod
    async def png_image(self, content: bytes, page_index: int) -> bytes:
        """One page drawn at a size that a vision model can read."""

    @abstractmethod
    async def picture_pages(self, content: bytes) -> tuple[PicturePage, ...]:
        """The scanned pages, and the text pages that hold a picture large enough to read."""


async def page_count_of(
    content: bytes, document_format: DocumentFormat, pdf_pages: PdfPages
) -> int | None:
    """None for a format that has no fixed pages, such as a Word document."""
    if document_format is DocumentFormat.PDF:
        return await pdf_pages.count(content)
    return 1 if document_format is DocumentFormat.IMAGE else None
