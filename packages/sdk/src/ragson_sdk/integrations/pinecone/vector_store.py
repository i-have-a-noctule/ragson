import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator, Mapping, Sequence
from contextlib import suppress
from typing import TypedDict, override

from pinecone import (
    AsyncIndex,
    AsyncPinecone,
    NotFoundError,
    PineconeError,
    ServerlessSpec,
    Vector,
)
from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_DIMENSIONS_FIELD,
    CATALOG_MANIFEST_FIELD,
    manifest_from_json,
)
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreWriteError
from ragson_sdk.vector_stores.records import (
    CONCEPT_TYPE_FIELD,
    ROOT_FOLDER_FIELD,
    STALE_AFTER_TIMESTAMP_FIELD,
    STATUS_FIELD,
    TAGS_FIELD,
    TRUST_TIER_FIELD,
    RecordFieldValue,
    StoredChunkRecord,
    chunk_from_record,
    chunk_to_record,
    current_timestamp,
)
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

UPSERT_BATCH_SIZE = 100
FETCH_BATCH_SIZE = 100
DELETE_BATCH_SIZE = 100
INDEX_READY_TIMEOUT_SECONDS = 300
CATALOG_INDEX_SUFFIX = "catalog"
CATALOG_VECTOR = [1.0]
CATALOG_METRIC = "dotproduct"
CHUNK_METRIC = "cosine"
TEXT_FIELD = "text"


def _record_fields(metadata: Mapping[str, object] | None) -> dict[str, RecordFieldValue]:
    return {
        field_name: field_value
        for field_name, field_value in (metadata or {}).items()
        if isinstance(field_value, str | int | float | bool) and field_name != TEXT_FIELD
    }


def _chunk_from_metadata(chunk_id: str, metadata: Mapping[str, object] | None) -> Chunk:
    chunk_text = str((metadata or {}).get(TEXT_FIELD, ""))
    return chunk_from_record(
        StoredChunkRecord(chunk_id=chunk_id, text=chunk_text, fields=_record_fields(metadata))
    )


def _stored_vector(stored_vector: Vector) -> StoredVector:
    return StoredVector(
        chunk=_chunk_from_metadata(stored_vector.id, stored_vector.metadata),
        vector=tuple(stored_vector.values),
    )


class PineconeVectorRecord(TypedDict):
    id: str
    values: list[float]
    metadata: JsonObject


def _chunk_vector(chunk: Chunk, vector: Sequence[float]) -> PineconeVectorRecord:
    record = chunk_to_record(chunk)
    metadata: JsonObject = {TEXT_FIELD: record.text, **record.fields}
    # Pinecone documents lists of strings, not empty lists, as metadata values.
    if chunk.concept.tags:
        metadata[TAGS_FIELD] = list(chunk.concept.tags)
    return {"id": record.chunk_id, "values": list(vector), "metadata": metadata}


def _concept_metadata_filter(concept_filter: ConceptFilter) -> JsonObject:
    conditions: list[JsonValue] = [
        {field_name: {"$in": list(allowed_values)}}
        for field_name, allowed_values in (
            (CONCEPT_TYPE_FIELD, concept_filter.concept_types),
            (STATUS_FIELD, concept_filter.statuses),
            (TRUST_TIER_FIELD, concept_filter.trust_tiers),
            (ROOT_FOLDER_FIELD, concept_filter.root_folders),
            (TAGS_FIELD, concept_filter.tags),
        )
        if allowed_values
    ]
    if concept_filter.exclude_stale:
        conditions.append({STALE_AFTER_TIMESTAMP_FIELD: {"$gt": current_timestamp()}})
    return {"$and": conditions}


class PineconeVectorStore(VectorStore):
    name = VectorStoreName.PINECONE
    vendor_errors = (PineconeError,)
    _catalog: AsyncIndex

    def __init__(
        self,
        *,
        api_key: str,
        cloud: str,
        region: str,
        index_prefix: str,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._client = AsyncPinecone(api_key=api_key)
        self._spec = ServerlessSpec(cloud=cloud, region=region)
        self._index_prefix = index_prefix
        self._indexes: dict[str, AsyncIndex] = {}
        self._index_locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    @override
    async def _connect(self) -> None:
        self._catalog = await self._index(
            f"{self._index_prefix}-{CATALOG_INDEX_SUFFIX}", len(CATALOG_VECTOR), CATALOG_METRIC
        )

    @override
    async def _ping(self) -> bool:
        await self._client.list_indexes()
        return True

    @override
    async def _server_version(self) -> str | None:
        return None

    @override
    async def _close(self) -> None:
        for index in self._indexes.values():
            await index.close()
        await self._client.close()

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        catalog_entry = await self._catalog_entry(request.collection)
        stored_manifest = catalog_entry.get(CATALOG_MANIFEST_FIELD)
        stored_dimensions = catalog_entry.get(CATALOG_DIMENSIONS_FIELD)
        if request.manifest is not None:
            stored_manifest = request.manifest.model_dump_json()
            stored_dimensions = stored_dimensions or request.manifest.embedding_dimensions
        if request.chunks:
            stored_dimensions = len(request.vectors[0])
            chunk_index = await self._chunk_index(stored_dimensions)
            response = await chunk_index.upsert(
                vectors=[
                    _chunk_vector(chunk, vector)
                    for chunk, vector in zip(request.chunks, request.vectors, strict=True)
                ],
                namespace=request.collection,
                batch_size=UPSERT_BATCH_SIZE,
                show_progress=False,
            )
            # The client collects the errors of its batches and raises none of them.
            if response.failed_item_count:
                raise VectorStoreWriteError(
                    client=type(self).__name__,
                    operation="upsert",
                    cause=(
                        f"rejected {response.failed_item_count} chunks: "
                        f"{response.errors[0].error_message}"
                    ),
                )
        await self._write_catalog_entry(request.collection, stored_manifest, stored_dimensions)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        chunk_index = await self._collection_index(request.collection)
        query_response = await chunk_index.query(
            namespace=request.collection,
            vector=list(request.vector),
            top_k=request.top_k,
            filter=_concept_metadata_filter(request.concept_filter)
            if request.concept_filter
            else None,
            include_metadata=True,
        )
        return tuple(
            VectorMatch(
                chunk=_chunk_from_metadata(match.id, match.metadata),
                cosine_similarity=match.score,
            )
            for match in query_response.matches
        )

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        chunk_index = await self._collection_index(request.collection)
        stored_chunks = tuple(
            [
                _chunk_from_metadata(stored_vector.id, stored_vector.metadata)
                async for stored_vector in self._stored_vectors_of(chunk_index, request.collection)
            ]
        )
        if request.concept_paths is None:
            return stored_chunks
        # Pinecone filters metadata only alongside a query vector, so a concept-path lookup
        # scans the namespace; graph seeds are small enough that this stays cheap.
        wanted_paths = set(request.concept_paths)
        return tuple(chunk for chunk in stored_chunks if chunk.concept_path in wanted_paths)

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        chunk_index = await self._collection_index(collection)
        return tuple(
            [
                _stored_vector(stored_vector)
                async for stored_vector in self._stored_vectors_of(chunk_index, collection)
            ]
        )

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        chunk_index = await self._collection_index(request.collection)
        stored_vectors: list[StoredVector] = []
        for id_batch in batched(request.chunk_ids, FETCH_BATCH_SIZE):
            fetched = await chunk_index.fetch(ids=list(id_batch), namespace=request.collection)
            stored_vectors.extend(_stored_vector(vector) for vector in fetched.vectors.values())
        return tuple(stored_vectors)

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        chunk_index = await self._collection_index(request.collection)
        chunk_ids = list(request.chunk_ids)
        for batch_start in range(0, len(chunk_ids), DELETE_BATCH_SIZE):
            await chunk_index.delete(
                ids=chunk_ids[batch_start : batch_start + DELETE_BATCH_SIZE],
                namespace=request.collection,
            )

    @override
    async def _delete_collection(self, collection: str) -> None:
        with suppress(CollectionNotFoundError, NotFoundError):
            chunk_index = await self._collection_index(collection)
            await chunk_index.delete(delete_all=True, namespace=collection)
        await self._catalog.delete(ids=[collection])

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        catalog_entry = await self._catalog_entry(collection)
        if not catalog_entry:
            return None
        chunk_index = await self._collection_index(collection)
        index_stats = await chunk_index.describe_index_stats()
        namespace_summary = index_stats.namespaces.get(collection)
        return VectorCollection(
            name=collection,
            chunk_count=namespace_summary.vector_count if namespace_summary else 0,
            manifest=manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD)),
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = await self._catalog_entry(collection)
        return manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD))

    @override
    async def _list_collections(self) -> Sequence[str]:
        return [
            listed_vector.id
            async for page in self._catalog.list()
            for listed_vector in page.vectors
            if listed_vector.id is not None
        ]

    async def _index(self, index_name: str, dimensions: int, metric: str) -> AsyncIndex:
        # One lock per index, so concurrent first uses of a dimension do not both create it.
        async with self._index_locks[index_name]:
            cached_index = self._indexes.get(index_name)
            if cached_index is not None:
                return cached_index
            if not await self._client.has_index(index_name):
                await self._client.create_index(
                    index_name,
                    spec=self._spec,
                    dimension=dimensions,
                    metric=metric,
                    timeout=INDEX_READY_TIMEOUT_SECONDS,
                )
            index = await self._client.index(name=index_name)
            self._indexes[index_name] = index
            return index

    async def _chunk_index(self, dimensions: int) -> AsyncIndex:
        return await self._index(f"{self._index_prefix}-{dimensions}", dimensions, CHUNK_METRIC)

    async def _collection_index(self, collection: str) -> AsyncIndex:
        catalog_entry = await self._catalog_entry(collection)
        dimensions = catalog_entry.get(CATALOG_DIMENSIONS_FIELD)
        if not isinstance(dimensions, int | float):
            raise CollectionNotFoundError(collection=collection)
        return await self._chunk_index(int(dimensions))

    async def _catalog_entry(self, collection: str) -> JsonObject:
        fetched = await self._catalog.fetch(ids=[collection])
        catalog_record = fetched.vectors.get(collection)
        return dict(catalog_record.metadata or {}) if catalog_record else {}

    async def _write_catalog_entry(
        self, collection: str, manifest_json: object, dimensions: object
    ) -> None:
        catalog_metadata = {
            field_name: field_value
            for field_name, field_value in (
                (CATALOG_MANIFEST_FIELD, manifest_json),
                (CATALOG_DIMENSIONS_FIELD, dimensions),
            )
            if field_value is not None
        }
        await self._catalog.upsert(
            vectors=[{"id": collection, "values": CATALOG_VECTOR, "metadata": catalog_metadata}],
            show_progress=False,
        )

    async def _stored_vectors_of(
        self, chunk_index: AsyncIndex, collection: str
    ) -> AsyncIterator[Vector]:
        async for page in chunk_index.list(namespace=collection, limit=FETCH_BATCH_SIZE):
            page_ids = [
                listed_vector.id for listed_vector in page.vectors if listed_vector.id is not None
            ]
            fetched = await chunk_index.fetch(ids=page_ids, namespace=collection)
            for stored_vector in fetched.vectors.values():
                yield stored_vector
