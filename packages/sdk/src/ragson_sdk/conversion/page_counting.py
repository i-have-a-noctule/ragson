from abc import ABC, abstractmethod

from ragson_sdk.conversion.schemas import DocumentFormat


class PdfPages(ABC):
    """Reads the pages of a PDF without its text, so it works on a scan too."""

    @abstractmethod
    async def count(self, content: bytes) -> int: ...

    @abstractmethod
    async def png_image(self, content: bytes, page_index: int) -> bytes:
        """One page drawn at a size that a vision model can read."""


async def page_count_of(
    content: bytes, document_format: DocumentFormat, pdf_pages: PdfPages
) -> int | None:
    """None for a format that has no fixed pages, such as a Word document."""
    if document_format is DocumentFormat.PDF:
        return await pdf_pages.count(content)
    return 1 if document_format is DocumentFormat.IMAGE else None
