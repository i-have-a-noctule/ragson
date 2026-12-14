from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator, Iterable, Iterator, Mapping, Sequence
from typing import ClassVar, final
from urllib.parse import urlsplit

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.search_engine.schemas import SearchDocument, SearchHit

DEFAULT_PORTS = {"http": 80, "https": 443}
REQUEST_TIMEOUT_SECONDS = 30
# An experiment sends many searches at once, and the ones over this wait for a free connection.
MAXIMUM_OPEN_CONNECTIONS = 32
# The engines reject a bulk request larger than 10% of their heap, which is 51 MB at 512 MB.
BULK_MAXIMUM_BYTES = 10 * 1024 * 1024
SCAN_PAGE_SIZE = 256
MISSING_DOCUMENT_STATUS = 404
# A lost scroll is also a 404. It must fail, because the copy of a collection deletes its source.
MISSING_INDEX_ERROR = "index_not_found_exception"


def url_with_port(url: str) -> str:
    parsed_url = urlsplit(url)
    default_port = DEFAULT_PORTS.get(parsed_url.scheme)
    if parsed_url.port is not None or default_port is None:
        return url
    return parsed_url._replace(netloc=f"{parsed_url.netloc}:{default_port}").geturl()


def index_actions(index: str, documents: Iterable[SearchDocument]) -> Iterator[JsonObject]:
    for document in documents:
        yield {
            "_op_type": "index",
            "_index": index,
            "_id": document.document_id,
            "_source": document.source,
        }


def delete_actions(index: str, document_ids: Iterable[str]) -> Iterator[JsonObject]:
    for document_id in document_ids:
        yield {"_op_type": "delete", "_index": index, "_id": document_id}


def failure_reasons(failed_items: Iterable[Mapping[str, JsonValue]]) -> tuple[str, ...]:
    """The reason of each failed bulk item, which the engines report as {operation: outcome}.

    The engines also report the deletion of a missing document as failed, and it is not.
    """
    return tuple(
        str(outcome.get("error") or outcome)
        for failed_item in failed_items
        for operation, outcome in failed_item.items()
        if isinstance(outcome, dict)
        and not (operation == "delete" and outcome.get("status") == MISSING_DOCUMENT_STATUS)
    )


class SearchEngineGateway(ABC):
    """The calls that Elasticsearch and OpenSearch share. Each gateway speaks to one cluster.

    A call on an index that does not exist raises SearchIndexNotFoundError.
    """

    vendor_errors: ClassVar[tuple[type[Exception], ...]]

    @abstractmethod
    async def ping(self) -> bool: ...

    @abstractmethod
    async def version(self) -> str: ...

    @abstractmethod
    async def close(self) -> None: ...

    @abstractmethod
    async def create_index(
        self, index: str, *, settings: JsonObject, mappings: JsonObject
    ) -> None: ...

    @abstractmethod
    async def metadata_of(self, index: str) -> JsonObject | None:
        """The `_meta` of the mapping, or None when the index does not exist."""

    @abstractmethod
    async def write_metadata(self, index: str, metadata: JsonObject) -> None: ...

    @abstractmethod
    async def index_names(self, pattern: str) -> tuple[str, ...]: ...

    @abstractmethod
    async def delete_index(self, index: str) -> None: ...

    @final
    async def write(self, index: str, documents: Sequence[SearchDocument]) -> tuple[str, ...]:
        """Returns the reason of each document that the engine rejected."""
        return await self._bulk(index_actions(index, documents))

    @final
    async def delete(self, index: str, document_ids: Sequence[str]) -> tuple[str, ...]:
        """Returns the reason of each failed deletion. A missing document is not a failure."""
        return await self._bulk(delete_actions(index, document_ids))

    @abstractmethod
    async def refresh(self, index: str) -> None: ...

    @abstractmethod
    async def count(self, index: str) -> int: ...

    @abstractmethod
    async def search(self, index: str, body: JsonObject) -> tuple[SearchHit, ...]: ...

    @abstractmethod
    def scan(self, index: str, body: JsonObject) -> AsyncGenerator[SearchHit]: ...

    @abstractmethod
    async def _bulk(self, actions: Iterator[JsonObject]) -> tuple[str, ...]:
        """Returns the reason of each action that failed."""
