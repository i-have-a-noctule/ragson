# pyright: reportUnknownMemberType=false
from collections.abc import AsyncGenerator, Generator, Iterator
from contextlib import contextmanager
from typing import ClassVar, override

from elasticsearch import ApiError, AsyncElasticsearch, NotFoundError, TransportError
from elasticsearch.helpers import ScanError, async_bulk, async_scan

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

ELASTICSEARCH_ERRORS = (ApiError, TransportError, ScanError)


@contextmanager
def _existing_index(index: str) -> Generator[None, None, None]:
    try:
        yield
    except NotFoundError as error:
        if error.message != MISSING_INDEX_ERROR:
            raise
        raise SearchIndexNotFoundError(index=index) from error


class ElasticsearchGateway(SearchEngineGateway):
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ELASTICSEARCH_ERRORS

    def __init__(
        self, *, url: str, api_key: str | None, user: str | None, password: str | None
    ) -> None:
        self._client = AsyncElasticsearch(
            url_with_port(url),
            api_key=api_key or None,
            basic_auth=(user, password or "") if user and not api_key else None,
            request_timeout=REQUEST_TIMEOUT_SECONDS,
            connections_per_node=MAXIMUM_OPEN_CONNECTIONS,
        )

    @override
    async def ping(self) -> bool:
        return await self._client.ping()

    @override
    async def version(self) -> str:
        return str((await self._client.info())["version"]["number"])

    @override
    async def close(self) -> None:
        await self._client.close()

    @override
    async def create_index(self, index: str, *, settings: JsonObject, mappings: JsonObject) -> None:
        await self._client.indices.create(index=index, settings=settings, mappings=mappings)

    @override
    async def metadata_of(self, index: str) -> JsonObject | None:
        try:
            response = await self._client.indices.get_mapping(index=index)
        except NotFoundError:
            return None
        return response[index]["mappings"].get("_meta", {})

    @override
    async def write_metadata(self, index: str, metadata: JsonObject) -> None:
        await self._client.indices.put_mapping(index=index, meta=metadata)

    @override
    async def index_names(self, pattern: str) -> tuple[str, ...]:
        return tuple(await self._client.indices.get_alias(index=pattern))

    @override
    async def delete_index(self, index: str) -> None:
        await self._client.indices.delete(index=index, ignore_unavailable=True)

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
        hits = async_scan(self._client, query=body, index=index, size=SCAN_PAGE_SIZE)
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
