from collections.abc import Sequence
from datetime import UTC, datetime
from typing import ClassVar, override

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.testing.schemas import StoredCollection
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.errors import CollectionNotFoundError
from ragson_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
    ChunkVectorsRequest,
    CollectionManifest,
    StoredVector,
    VectorCollection,
    VectorMatch,
    VectorQueryRequest,
    VectorStoreName,
    VectorUpsertRequest,
)


class FakeVectorStore(VectorStore):
    name: ClassVar[VectorStoreName] = VectorStoreName.CHROMA
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (ConnectionError,)

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self.collections: dict[str, StoredCollection] = {}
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
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        stored = self.collections.setdefault(request.collection, StoredCollection())
        for chunk, vector in zip(request.chunks, request.vectors, strict=True):
            stored.chunks[chunk.chunk_id] = chunk
            stored.vectors[chunk.chunk_id] = tuple(vector)
        if request.manifest is not None:
            stored.manifest = request.manifest

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        stored = self._stored(request.collection)
        concept_filter = request.concept_filter
        now = datetime.now(UTC)
        return [
            VectorMatch(
                chunk=chunk,
                cosine_similarity=max(
                    -1.0,
                    min(
                        1.0,
                        sum(
                            query_component * stored_component
                            for query_component, stored_component in zip(
                                request.vector, stored.vectors[chunk_id], strict=True
                            )
                        ),
                    ),
                ),
            )
            for chunk_id, chunk in stored.chunks.items()
            if concept_filter is None or concept_filter.matches(chunk, now=now)
        ]

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        chunks = self._stored(request.collection).chunks.values()
        if request.concept_paths is None:
            return tuple(chunks)
        return tuple(chunk for chunk in chunks if chunk.concept_path in request.concept_paths)

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        stored = self._stored(collection)
        return tuple(
            StoredVector(chunk=chunk, vector=stored.vectors[chunk_id])
            for chunk_id, chunk in stored.chunks.items()
        )

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        wanted_ids = set(request.chunk_ids)
        return tuple(
            stored
            for stored in await self._fetch_vectors(request.collection)
            if stored.chunk.chunk_id in wanted_ids
        )

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        stored = self._stored(request.collection)
        for chunk_id in request.chunk_ids:
            stored.chunks.pop(chunk_id, None)
            stored.vectors.pop(chunk_id, None)

    @override
    async def _delete_collection(self, collection: str) -> None:
        self.collections.pop(collection, None)

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        stored = self._stored(collection)
        return VectorCollection(
            name=collection, chunk_count=len(stored.chunks), manifest=stored.manifest
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        return self._stored(collection).manifest

    @override
    async def _list_collections(self) -> Sequence[str]:
        return list(self.collections)

    def _stored(self, collection: str) -> StoredCollection:
        stored = self.collections.get(collection)
        if stored is None:
            raise CollectionNotFoundError(collection=collection)
        return stored
