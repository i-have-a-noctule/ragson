# pyright: reportUnknownMemberType=false
from collections.abc import AsyncGenerator, Generator, Iterator
from contextlib import contextmanager
from typing import Any, ClassVar, override

from opensearchpy import AsyncOpenSearch, NotFoundError, OpenSearchException
from opensearchpy.helpers import async_bulk, async_scan

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.search_engine.errors import SearchIndexNotFoundError
from ragson_sdk.integrations.search_engine.gateway import (
    BULK_MAXIMUM_BYTES,
    MAXIMUM_OPEN_CONNECTIONS,
    MISSING_INDEX_ERROR,
    REQUEST_TIMEOUT_SECONDS,
    SCAN_PAGE_SIZE,
    SearchEngineGateway,
    failure_reasons,
    url_with_port,
)
from ragson_sdk.integrations.search_engine.schemas import SearchHit

OPENSEARCH_ERRORS = (OpenSearchException,)


@contextmanager
def _existing_index(index: str) -> Generator[None, None, None]:
    try:
        yield
    except NotFoundError as error:
        if error.error != MISSING_INDEX_ERROR:
            raise
        raise SearchIndexNotFoundError(index=index) from error


class OpenSearchGateway(SearchEngineGateway):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = OPENSEARCH_ERRORS

    def __init__(self, *, url: str, user: str | None, password: str | None) -> None:
        self._client = AsyncOpenSearch(
            hosts=[url_with_port(url)],
            http_auth=(user, password or "") if user else None,
            timeout=REQUEST_TIMEOUT_SECONDS,
            maxsize=MAXIMUM_OPEN_CONNECTIONS,
        )

    @override
    async def ping(self) -> bool:
        return bool(await self._client.ping())

    @override
    async def version(self) -> str:
        try:
            return str((await self._client.info())["version"]["number"])
        except (KeyError, TypeError) as error:
            raise OpenSearchException("the server at this address is not OpenSearch") from error

    @override
    async def close(self) -> None:
        await self._client.close()

    @override
    async def create_index(self, index: str, *, settings: JsonObject, mappings: JsonObject) -> None:
        await self._client.indices.create(
            index=index, body={"settings": settings, "mappings": mappings}
        )

    @override
    async def metadata_of(self, index: str) -> JsonObject | None:
        try:
            response = await self._client.indices.get_mapping(index=index)
        except NotFoundError:
            return None
        return response[index]["mappings"].get("_meta", {})

    @override
    async def write_metadata(self, index: str, metadata: JsonObject) -> None:
        await self._client.indices.put_mapping(index=index, body={"_meta": metadata})

    @override
    async def index_names(self, pattern: str) -> tuple[str, ...]:
        return tuple(await self._client.indices.get_alias(index=pattern))

    @override
    async def delete_index(self, index: str) -> None:
        await self._client.indices.delete(index=index, params={"ignore_unavailable": "true"})

    @override
    async def refresh(self, index: str) -> None:
        with _existing_index(index):
            await self._client.indices.refresh(index=index)

    @override
    async def count(self, index: str) -> int:
        with _existing_index(index):
            return int((await self._client.count(index=index))["count"])

    @override
    async def search(self, index: str, body: JsonObject) -> tuple[SearchHit, ...]:
        with _existing_index(index):
            response = await self._client.search(index=index, body=body)
        return tuple(
            SearchHit(score=hit["_score"], source=hit["_source"])
            for hit in response["hits"]["hits"]
        )

    @override
    async def scan(self, index: str, body: JsonObject) -> AsyncGenerator[SearchHit]:
        # The vendor annotates this async generator as a coroutine.
        hits: AsyncGenerator[Any] = async_scan(  # pyright: ignore[reportAssignmentType]
            self._client, query=body, index=index, size=SCAN_PAGE_SIZE
        )
        with _existing_index(index):
            async for hit in hits:
                yield SearchHit(score=hit["_score"] or 0.0, source=hit["_source"])

    @override
    async def _bulk(self, actions: Iterator[JsonObject]) -> tuple[str, ...]:
        _, failed_items = await async_bulk(
            self._client,
            actions,
            raise_on_error=False,
            max_chunk_bytes=BULK_MAXIMUM_BYTES,
        )
        return failure_reasons(failed_items) if isinstance(failed_items, list) else ()
