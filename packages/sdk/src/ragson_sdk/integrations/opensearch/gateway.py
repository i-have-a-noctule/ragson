# pyright: reportUnknownMemberType=false
from collections.abc import Generator, Iterator, Sequence
from contextlib import contextmanager
from typing import ClassVar, override

from opensearchpy import NotFoundError, OpenSearch, OpenSearchException
from opensearchpy.helpers import bulk, scan

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.search_engine.errors import SearchIndexNotFoundError
from ragson_sdk.integrations.search_engine.gateway import (
    BULK_MAXIMUM_BYTES,
    MAXIMUM_OPEN_CONNECTIONS,
    MISSING_INDEX_ERROR,
    REQUEST_TIMEOUT_SECONDS,
    SCAN_PAGE_SIZE,
    SearchEngineGateway,
    delete_actions,
    failure_reasons,
    index_actions,
    url_with_port,
)
from ragson_sdk.integrations.search_engine.schemas import SearchDocument, SearchHit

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
        self._client = OpenSearch(
            hosts=[url_with_port(url)],
            http_auth=(user, password or "") if user else None,
            timeout=REQUEST_TIMEOUT_SECONDS,
            pool_maxsize=MAXIMUM_OPEN_CONNECTIONS,
        )
        try:
            self.version()
        except self.vendor_errors:
            self._client.close()
            raise

    @override
    def ping(self) -> bool:
        return bool(self._client.ping())

    @override
    def version(self) -> str:
        try:
            return str(self._client.info()["version"]["number"])
        except (KeyError, TypeError) as error:
            raise OpenSearchException("the server at this address is not OpenSearch") from error

    @override
    def close(self) -> None:
        self._client.close()

    @override
    def create_index(self, index: str, *, settings: JsonObject, mappings: JsonObject) -> None:
        self._client.indices.create(index=index, body={"settings": settings, "mappings": mappings})

    @override
    def metadata_of(self, index: str) -> JsonObject | None:
        try:
            response = self._client.indices.get_mapping(index=index)
        except NotFoundError:
            return None
        return response[index]["mappings"].get("_meta", {})

    @override
    def write_metadata(self, index: str, metadata: JsonObject) -> None:
        self._client.indices.put_mapping(index=index, body={"_meta": metadata})

    @override
    def index_names(self, pattern: str) -> tuple[str, ...]:
        return tuple(self._client.indices.get_alias(index=pattern))

    @override
    def delete_index(self, index: str) -> None:
        self._client.indices.delete(index=index, params={"ignore_unavailable": "true"})

    @override
    def write(self, index: str, documents: Sequence[SearchDocument]) -> tuple[str, ...]:
        return self._bulk(index_actions(index, documents))

    @override
    def delete(self, index: str, document_ids: Sequence[str]) -> tuple[str, ...]:
        return self._bulk(delete_actions(index, document_ids))

    @override
    def refresh(self, index: str) -> None:
        with _existing_index(index):
            self._client.indices.refresh(index=index)

    @override
    def count(self, index: str) -> int:
        with _existing_index(index):
            return int(self._client.count(index=index)["count"])

    @override
    def search(self, index: str, body: JsonObject) -> tuple[SearchHit, ...]:
        with _existing_index(index):
            response = self._client.search(index=index, body=body)
        return tuple(
            SearchHit(score=hit["_score"], source=hit["_source"])
            for hit in response["hits"]["hits"]
        )

    @override
    def scan(self, index: str, body: JsonObject) -> Iterator[SearchHit]:
        with _existing_index(index):
            for hit in scan(self._client, query=body, index=index, size=SCAN_PAGE_SIZE):
                yield SearchHit(score=hit["_score"] or 0.0, source=hit["_source"])

    def _bulk(self, actions: Iterator[JsonObject]) -> tuple[str, ...]:
        _, failed_items = bulk(
            self._client,
            actions,
            raise_on_error=False,
            max_chunk_bytes=BULK_MAXIMUM_BYTES,
        )
        return failure_reasons(failed_items)
