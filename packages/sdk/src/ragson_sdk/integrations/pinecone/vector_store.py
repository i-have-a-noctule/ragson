import threading
from collections.abc import Iterator, Mapping, Sequence
from contextlib import suppress
from typing import TypedDict, override

from pinecone import Index, NotFoundError, Pinecone, PineconeError, ServerlessSpec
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
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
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
        self._client = Pinecone(api_key=api_key)
        self._spec = ServerlessSpec(cloud=cloud, region=region)
        self._index_prefix = index_prefix
        self._indexes: dict[str, Index] = {}
        self._index_lock = threading.Lock()
        try:
            self._catalog = self._index(
                f"{index_prefix}-{CATALOG_INDEX_SUFFIX}", len(CATALOG_VECTOR), CATALOG_METRIC
            )
        except self.vendor_errors as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    def _ping(self) -> bool:
        self._client.list_indexes()
        return True

    @override
    def _server_version(self) -> str | None:
        return None

    @override
    def _close(self) -> None:
        return None

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        catalog_entry = self._catalog_entry(request.collection)
        stored_manifest = catalog_entry.get(CATALOG_MANIFEST_FIELD)
        stored_dimensions = catalog_entry.get(CATALOG_DIMENSIONS_FIELD)
        if request.manifest is not None:
            stored_manifest = request.manifest.model_dump_json()
            stored_dimensions = stored_dimensions or request.manifest.embedding_dimensions
        if request.chunks:
            stored_dimensions = len(request.vectors[0])
            self._chunk_index(stored_dimensions).upsert(
                vectors=[
                    _chunk_vector(chunk, vector)
                    for chunk, vector in zip(request.chunks, request.vectors, strict=True)
                ],
                namespace=request.collection,
                batch_size=UPSERT_BATCH_SIZE,
                show_progress=False,
            )
        self._write_catalog_entry(request.collection, stored_manifest, stored_dimensions)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        query_response = self._collection_index(request.collection).query(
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
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        stored_chunks = self._fetch_all(
            self._collection_index(request.collection), request.collection
        )
        if request.concept_paths is None:
            return tuple(stored_chunks)
        # Pinecone filters metadata only alongside a query vector, so a concept-path lookup
        # scans the namespace; graph seeds are small enough that this stays cheap.
        wanted_paths = set(request.concept_paths)
        return tuple(chunk for chunk in stored_chunks if chunk.concept_path in wanted_paths)

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        chunk_index = self._collection_index(collection)
        return tuple(
            StoredVector(
                chunk=_chunk_from_metadata(chunk_id, stored_vector.metadata),
                vector=tuple(stored_vector.values),
            )
            for page in chunk_index.list(namespace=collection, limit=FETCH_BATCH_SIZE)
            for chunk_id, stored_vector in chunk_index.fetch(
                ids=[listed.id for listed in page.vectors if listed.id is not None],
                namespace=collection,
            ).vectors.items()
        )

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        chunk_index = self._collection_index(request.collection)
        return tuple(
            StoredVector(
                chunk=_chunk_from_metadata(chunk_id, stored_vector.metadata),
                vector=tuple(stored_vector.values),
            )
            for id_batch in batched(request.chunk_ids, FETCH_BATCH_SIZE)
            for chunk_id, stored_vector in chunk_index.fetch(
                ids=list(id_batch), namespace=request.collection
            ).vectors.items()
        )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        chunk_index = self._collection_index(request.collection)
        chunk_ids = list(request.chunk_ids)
        for batch_start in range(0, len(chunk_ids), DELETE_BATCH_SIZE):
            chunk_index.delete(
                ids=chunk_ids[batch_start : batch_start + DELETE_BATCH_SIZE],
                namespace=request.collection,
            )

    @override
    def _delete_collection(self, collection: str) -> None:
        with suppress(CollectionNotFoundError, NotFoundError):
            self._collection_index(collection).delete(delete_all=True, namespace=collection)
        self._catalog.delete(ids=[collection])

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        catalog_entry = self._catalog_entry(collection)
        if not catalog_entry:
            return None
        namespaces = self._collection_index(collection).describe_index_stats().namespaces
        namespace_summary = namespaces.get(collection)
        return VectorCollection(
            name=collection,
            chunk_count=namespace_summary.vector_count if namespace_summary else 0,
            manifest=manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD)),
        )

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = self._catalog_entry(collection)
        return manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD))

    @override
    def _list_collections(self) -> Sequence[str]:
        return [
            listed_vector.id
            for page in self._catalog.list()
            for listed_vector in page.vectors
            if listed_vector.id is not None
        ]

    def _index(self, index_name: str, dimensions: int, metric: str) -> Index:
        # Serialized so concurrent first uses of a dimension do not both create the index.
        with self._index_lock:
            cached_index = self._indexes.get(index_name)
            if cached_index is not None:
                return cached_index
            if not self._client.has_index(index_name):
                self._client.create_index(
                    index_name,
                    spec=self._spec,
                    dimension=dimensions,
                    metric=metric,
                    timeout=INDEX_READY_TIMEOUT_SECONDS,
                )
            index = self._client.index(name=index_name)
            self._indexes[index_name] = index
            return index

    def _chunk_index(self, dimensions: int) -> Index:
        return self._index(f"{self._index_prefix}-{dimensions}", dimensions, CHUNK_METRIC)

    def _collection_index(self, collection: str) -> Index:
        dimensions = self._catalog_entry(collection).get(CATALOG_DIMENSIONS_FIELD)
        if not isinstance(dimensions, int | float):
            raise CollectionNotFoundError(collection=collection)
        return self._chunk_index(int(dimensions))

    def _catalog_entry(self, collection: str) -> JsonObject:
        catalog_record = self._catalog.fetch(ids=[collection]).vectors.get(collection)
        return dict(catalog_record.metadata or {}) if catalog_record else {}

    def _write_catalog_entry(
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
        self._catalog.upsert(
            vectors=[{"id": collection, "values": CATALOG_VECTOR, "metadata": catalog_metadata}],
            show_progress=False,
        )

    def _fetch_all(self, chunk_index: Index, collection: str) -> Iterator[Chunk]:
        for page in chunk_index.list(namespace=collection, limit=FETCH_BATCH_SIZE):
            page_ids = [
                listed_vector.id for listed_vector in page.vectors if listed_vector.id is not None
            ]
            fetched_vectors = chunk_index.fetch(ids=page_ids, namespace=collection).vectors
            for chunk_id, stored_vector in fetched_vectors.items():
                yield _chunk_from_metadata(chunk_id, stored_vector.metadata)
