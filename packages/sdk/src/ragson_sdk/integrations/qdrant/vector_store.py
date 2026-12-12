from collections.abc import Iterator, Sequence
from typing import override

from qdrant_client import QdrantClient
from qdrant_client.http.exceptions import ResponseHandlingException, UnexpectedResponse
from qdrant_client.models import (
    Condition,
    Distance,
    FieldCondition,
    Filter,
    MatchAny,
    PayloadSchemaType,
    PointIdsList,
    PointStruct,
    Range,
    Record,
    VectorParams,
)

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_DIMENSIONS_FIELD,
    CATALOG_MANIFEST_FIELD,
    CATALOG_NAME,
    CATALOG_NAME_FIELD,
    manifest_from_json,
    stable_point_id,
)
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
from ragson_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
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

CLIENT_TIMEOUT_SECONDS = 30
SCROLL_PAGE_SIZE = 256
UPSERT_BATCH_SIZE = 128
CATALOG_VECTOR = [1.0]
CATALOG_VECTOR_SIZE = len(CATALOG_VECTOR)
CHUNK_ID_FIELD = "chunk_id"
TEXT_FIELD = "text"
PAYLOAD_INDEXES = {
    CONCEPT_PATH_FIELD: PayloadSchemaType.KEYWORD,
    CONCEPT_TYPE_FIELD: PayloadSchemaType.KEYWORD,
    STATUS_FIELD: PayloadSchemaType.KEYWORD,
    TRUST_TIER_FIELD: PayloadSchemaType.KEYWORD,
    ROOT_FOLDER_FIELD: PayloadSchemaType.KEYWORD,
    TAGS_FIELD: PayloadSchemaType.KEYWORD,
    STALE_AFTER_TIMESTAMP_FIELD: PayloadSchemaType.FLOAT,
}


def _chunk_from_payload(payload: JsonObject | None) -> Chunk:
    stored_fields = payload or {}
    record_fields: dict[str, RecordFieldValue] = {
        field_name: field_value
        for field_name, field_value in stored_fields.items()
        if isinstance(field_value, str | int | float | bool)
    }
    return chunk_from_record(
        StoredChunkRecord(
            chunk_id=str(stored_fields[CHUNK_ID_FIELD]),
            text=str(stored_fields[TEXT_FIELD]),
            fields=record_fields,
        )
    )


def _chunk_payload(chunk: Chunk) -> JsonObject:
    record = chunk_to_record(chunk)
    return {
        CHUNK_ID_FIELD: record.chunk_id,
        TEXT_FIELD: record.text,
        TAGS_FIELD: list(chunk.concept.tags),
        **record.fields,
    }


def _concept_filter(concept_filter: ConceptFilter) -> Filter:
    conditions: list[Condition] = [
        FieldCondition(key=field_name, match=MatchAny(any=list(allowed_values)))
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
        conditions.append(
            FieldCondition(key=STALE_AFTER_TIMESTAMP_FIELD, range=Range(gt=current_timestamp()))
        )
    return Filter(must=conditions)


def _stored_vector(record: Record) -> StoredVector:
    stored_vector = record.vector
    dense_components = (
        [component for component in stored_vector if isinstance(component, float)]
        if isinstance(stored_vector, list)
        else []
    )
    if not isinstance(stored_vector, list) or len(dense_components) != len(stored_vector):
        raise VectorStoreOperationError(
            client="QdrantVectorStore",
            operation="copy_collection",
            cause=f"point {record.id} has no single dense vector",
        )
    return StoredVector(chunk=_chunk_from_payload(record.payload), vector=tuple(dense_components))


class QdrantVectorStore(VectorStore):
    name = VectorStoreName.QDRANT
    vendor_errors = (UnexpectedResponse, ResponseHandlingException)

    def __init__(
        self, *, url: str, api_key: str | None = None, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._client = QdrantClient(url=url, api_key=api_key, timeout=CLIENT_TIMEOUT_SECONDS)
        try:
            self._ensure_catalog()
        except self.vendor_errors as error:
            self._client.close()
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    def _ping(self) -> bool:
        self._client.get_collections()
        return True

    @override
    def _server_version(self) -> str | None:
        return self._client.info().version

    @override
    def _close(self) -> None:
        self._client.close()

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        catalog_entry = self._catalog_entry(request.collection) or {}
        stored_manifest = catalog_entry.get(CATALOG_MANIFEST_FIELD)
        stored_dimensions = catalog_entry.get(CATALOG_DIMENSIONS_FIELD)
        if request.manifest is not None:
            stored_manifest = request.manifest.model_dump_json()
        if request.chunks:
            stored_dimensions = len(request.vectors[0])
            self._ensure_chunk_collection(request.collection, stored_dimensions)
            self._upsert_points(request)
        self._write_catalog_entry(request.collection, stored_manifest, stored_dimensions)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        self._ensure_collection_exists(request.collection)
        scored_points = self._client.query_points(
            request.collection,
            query=list(request.vector),
            query_filter=_concept_filter(request.concept_filter)
            if request.concept_filter
            else None,
            limit=request.top_k,
            with_payload=True,
        ).points
        return tuple(
            VectorMatch(chunk=_chunk_from_payload(point.payload), cosine_similarity=point.score)
            for point in scored_points
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        self._ensure_collection_exists(request.collection)
        concept_filter = (
            Filter(
                must=[
                    FieldCondition(
                        key=CONCEPT_PATH_FIELD, match=MatchAny(any=list(request.concept_paths))
                    )
                ]
            )
            if request.concept_paths is not None
            else None
        )
        return tuple(
            _chunk_from_payload(record.payload)
            for record in self._scroll(request.collection, scroll_filter=concept_filter)
        )

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        self._ensure_collection_exists(collection)
        return tuple(
            _stored_vector(record) for record in self._scroll(collection, with_vectors=True)
        )

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        self._ensure_collection_exists(request.collection)
        records = self._client.retrieve(
            request.collection,
            ids=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids],
            with_payload=True,
            with_vectors=True,
        )
        return tuple(_stored_vector(record) for record in records)

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        self._ensure_collection_exists(request.collection)
        self._client.delete(
            request.collection,
            points_selector=PointIdsList(
                points=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
            ),
        )

    @override
    def _delete_collection(self, collection: str) -> None:
        if self._client.collection_exists(collection):
            self._client.delete_collection(collection)
        self._client.delete(
            CATALOG_NAME, points_selector=PointIdsList(points=[stable_point_id(collection)])
        )

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        catalog_entry = self._catalog_entry(collection)
        if catalog_entry is None:
            return None
        chunk_count = (
            self._client.count(collection, exact=True).count
            if self._client.collection_exists(collection)
            else 0
        )
        return VectorCollection(
            name=collection,
            chunk_count=chunk_count,
            manifest=manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD)),
        )

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = self._catalog_entry(collection)
        if catalog_entry is None:
            return None
        return manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD))

    @override
    def _list_collections(self) -> Sequence[str]:
        return [
            str((record.payload or {})[CATALOG_NAME_FIELD]) for record in self._scroll(CATALOG_NAME)
        ]

    def _ensure_catalog(self) -> None:
        if self._client.collection_exists(CATALOG_NAME):
            return
        self._client.create_collection(
            CATALOG_NAME,
            vectors_config=VectorParams(size=CATALOG_VECTOR_SIZE, distance=Distance.DOT),
        )

    def _ensure_collection_exists(self, collection: str) -> None:
        if not self._client.collection_exists(collection):
            raise CollectionNotFoundError(collection=collection)

    def _ensure_chunk_collection(self, collection: str, dimensions: int) -> None:
        if not self._client.collection_exists(collection):
            self._client.create_collection(
                collection, vectors_config=VectorParams(size=dimensions, distance=Distance.COSINE)
            )
        indexed_fields = self._client.get_collection(collection).payload_schema
        for field_name, field_schema in PAYLOAD_INDEXES.items():
            if field_name not in indexed_fields:
                self._client.create_payload_index(collection, field_name, field_schema=field_schema)

    def _upsert_points(self, request: VectorUpsertRequest) -> None:
        points = [
            PointStruct(
                id=stable_point_id(chunk.chunk_id),
                vector=list(vector),
                payload=_chunk_payload(chunk),
            )
            for chunk, vector in zip(request.chunks, request.vectors, strict=True)
        ]
        for batch_start in range(0, len(points), UPSERT_BATCH_SIZE):
            self._client.upsert(
                request.collection, points=points[batch_start : batch_start + UPSERT_BATCH_SIZE]
            )

    def _catalog_entry(self, collection: str) -> JsonObject | None:
        records = self._client.retrieve(
            CATALOG_NAME, ids=[stable_point_id(collection)], with_payload=True
        )
        return records[0].payload if records else None

    def _write_catalog_entry(
        self, collection: str, manifest_json: object, dimensions: object
    ) -> None:
        catalog_point = PointStruct(
            id=stable_point_id(collection),
            vector=CATALOG_VECTOR,
            payload={
                CATALOG_NAME_FIELD: collection,
                CATALOG_MANIFEST_FIELD: manifest_json,
                CATALOG_DIMENSIONS_FIELD: dimensions,
            },
        )
        self._client.upsert(CATALOG_NAME, points=[catalog_point])

    def _scroll(
        self, collection: str, scroll_filter: Filter | None = None, *, with_vectors: bool = False
    ) -> Iterator[Record]:
        next_offset = None
        while True:
            records, next_offset = self._client.scroll(
                collection,
                scroll_filter=scroll_filter,
                limit=SCROLL_PAGE_SIZE,
                offset=next_offset,
                with_payload=True,
                with_vectors=with_vectors,
            )
            yield from records
            if next_offset is None:
                return
