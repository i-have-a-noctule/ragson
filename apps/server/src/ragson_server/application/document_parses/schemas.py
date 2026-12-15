from collections.abc import Awaitable, Callable

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.ingestion.index_options import IndexOptions

DocumentParserOf = Callable[[IndexOptions], Awaitable[DocumentConverter]]
