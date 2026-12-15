from collections.abc import Awaitable, Callable

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.ingestion.index_options import IndexOptions

DocumentParserOf = Callable[[IndexOptions], Awaitable[DocumentConverter]]


class ParseSize(FrozenModel):
    """What a parser still has to read. A Word or HTML file counts as a file with no pages."""

    files: int
    pages: int
    cached_pages: int
    is_paid: bool


class FilePages(FrozenModel):
    file_name: str
    format: DocumentFormat
    # None for a format that has no fixed pages.
    pages: int | None
