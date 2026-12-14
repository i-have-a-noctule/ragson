import re
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import ClassVar, override

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.errors import LexicalCollectionNotFoundError
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalColumnWeights,
    LexicalDeletionRequest,
    LexicalMatch,
    LexicalSearchRequest,
    LexicalStoreName,
    LexicalUpsertRequest,
)
from ragson_sdk.testing.schemas import StoredLexicalCollection
from ragson_sdk.tracing.base import TracingRuntime

WORD_PATTERN = re.compile(r"\w+")


class FakeLexicalStore(LexicalStore):
    name: ClassVar[LexicalStoreName] = LexicalStoreName.SQLITE_FTS5
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (ConnectionError,)

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self.collections: dict[str, StoredLexicalCollection] = {}
        self.reachable = True

    def chunks_in(self, collection: str) -> tuple[Chunk, ...]:
        stored = self.collections.get(collection)
        return tuple(stored.chunks.values()) if stored else ()

    @override
    async def _ping(self) -> bool:
        return self.reachable

    @override
    async def _server_version(self) -> str | None:
        return None

    @override
    async def _close(self) -> None:
        return None

    @override
    async def _upsert(self, request: LexicalUpsertRequest) -> None:
        stored = self.collections.setdefault(
            request.collection, StoredLexicalCollection(language=request.language)
        )
        for chunk in request.chunks:
            stored.chunks[chunk.chunk_id] = chunk
        if request.manifest is not None:
            stored.manifest = request.manifest

    @override
    async def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        stored = self._stored(request.collection)
        query_words = _words(request.query)
        concept_filter = request.concept_filter
        now = datetime.now(UTC)
        return [
            LexicalMatch(
                chunk=chunk,
                relevance=_weighted_overlap(chunk, query_words, request.column_weights),
            )
            for chunk in stored.chunks.values()
            if concept_filter is None or concept_filter.matches(chunk, now=now)
        ]

    @override
    async def _chunks(self, collection: str) -> tuple[Chunk, ...]:
        return tuple(self._stored(collection).chunks.values())

    @override
    async def _delete_chunks(self, request: LexicalDeletionRequest) -> None:
        stored = self._stored(request.collection)
        for chunk_id in request.chunk_ids:
            stored.chunks.pop(chunk_id, None)

    @override
    async def _clear_manifest(self, collection: str) -> None:
        self._stored(collection).manifest = None

    @override
    async def _delete_collection(self, collection: str) -> None:
        self.collections.pop(collection, None)

    @override
    async def _describe_collection(self, collection: str) -> LexicalCollection:
        stored = self._stored(collection)
        return LexicalCollection(
            name=collection,
            language=stored.language,
            chunk_count=len(stored.chunks),
            manifest=stored.manifest,
        )

    @override
    async def _list_collections(self) -> Sequence[str]:
        return list(self.collections)

    def _stored(self, collection: str) -> StoredLexicalCollection:
        stored = self.collections.get(collection)
        if stored is None:
            raise LexicalCollectionNotFoundError(collection=collection)
        return stored


def _words(text: str | None) -> set[str]:
    return set(WORD_PATTERN.findall((text or "").lower()))


def _weighted_overlap(
    chunk: Chunk, query_words: set[str], column_weights: LexicalColumnWeights
) -> float:
    return (
        len(query_words & _words(chunk.search_text)) * column_weights.text
        + len(query_words & _words(chunk.heading_path)) * column_weights.heading
        + len(query_words & _words(chunk.concept.title)) * column_weights.title
    )
