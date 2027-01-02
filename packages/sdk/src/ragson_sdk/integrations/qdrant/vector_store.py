from collections.abc import AsyncIterator, Sequence
from http import HTTPStatus
from typing import override
from urllib.parse import urlsplit

from qdrant_client import AsyncQdrantClient
from qdrant_client.http.exceptions import ResponseHandlingException, UnexpectedResponse
from qdrant_client.models import (
    BinaryQuantization,
    BinaryQuantizationConfig,
    Condition,
    Distance,
    FieldCondition,
    Filter,
    MatchAny,
    PayloadSchemaType,
    PointIdsList,
    PointStruct,
    QuantizationConfig,
    QuantizationSearchParams,
    Range,
    Record,
    ScalarQuantization,
    ScalarQuantizationConfig,
    ScalarType,
    SearchParams,
    VectorParams,
)

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.ingestion.index_options import VectorQuantization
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
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT, RESCORE_OVERSAMPLING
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
QUANTIZATION_CONFIGS: dict[VectorQuantization, QuantizationConfig] = {
    VectorQuantization.INT8: ScalarQuantization(
        scalar=ScalarQuantizationConfig(type=ScalarType.INT8, always_ram=True)
    ),
    VectorQuantization.BINARY: BinaryQuantization(binary=BinaryQuantizationConfig(always_ram=True)),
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


def _search_params(request: VectorQueryRequest) -> SearchParams | None:
    if request.quantization is VectorQuantization.NONE:
        return None
    return SearchParams(
        quantization=QuantizationSearchParams(
            rescore=request.rescore, oversampling=RESCORE_OVERSAMPLING if request.rescore else None
        )
    )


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


def transport_headers(url: str) -> dict[str, str]:
    """Uncompressed responses over plain HTTP, the transport of a Qdrant on the same network.

    On a reused connection, Qdrant 1.19 holds the end of a small gzip response for about 40 ms.
    """
    return {"accept-encoding": "identity"} if urlsplit(url).scheme == "http" else {}


class QdrantVectorStore(VectorStore):
    name = VectorStoreName.QDRANT
    quantization_support = QUANTIZATION_SUPPORT[name]
    vendor_errors = (UnexpectedResponse, ResponseHandlingException)

    def __init__(
        self, *, url: str, api_key: str | None = None, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        # The compatibility check would call the server from a thread that this object starts.
        self._client = AsyncQdrantClient(
            url=url,
            api_key=api_key,
            timeout=CLIENT_TIMEOUT_SECONDS,
            check_compatibility=False,
            # Ragson sends vectors, never text to embed. Without this the client searches each
            # float of each vector for a text that it must embed itself.
            cloud_inference=True,
            headers=transport_headers(url),
        )

    @override
    async def _connect(self) -> None:
        await self._ensure_catalog()

    @override
    async def _ping(self) -> bool:
        await self._client.get_collections()
        return True

    @override
    async def _server_version(self) -> str | None:
        return (await self._client.info()).version

    @override
    async def _close(self) -> None:
        await self._client.close()

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        catalog_entry = await self._catalog_entry(request.collection) or {}
        stored_manifest = catalog_entry.get(CATALOG_MANIFEST_FIELD)
        stored_dimensions = catalog_entry.get(CATALOG_DIMENSIONS_FIELD)
        if request.manifest is not None:
            stored_manifest = request.manifest.model_dump_json()
        if request.chunks:
            stored_dimensions = len(request.vectors[0])
            await self._ensure_chunk_collection(
                request.collection, stored_dimensions, request.quantization
            )
            await self._upsert_points(request)
        await self._write_catalog_entry(request.collection, stored_manifest, stored_dimensions)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        await self._ensure_collection_exists(request.collection)
        response = await self._client.query_points(
            request.collection,
            query=list(request.vector),
            query_filter=_concept_filter(request.concept_filter)
            if request.concept_filter
            else None,
            limit=request.top_k,
            search_params=_search_params(request),
            with_payload=True,
        )
        return tuple(
            VectorMatch(chunk=_chunk_from_payload(point.payload), cosine_similarity=point.score)
            for point in response.points
        )

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        await self._ensure_collection_exists(request.collection)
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
            [
                _chunk_from_payload(record.payload)
                async for record in self._scroll(request.collection, scroll_filter=concept_filter)
            ]
        )

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        await self._ensure_collection_exists(request.collection)
        records = await self._client.retrieve(
            request.collection,
            ids=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids],
            with_payload=True,
            with_vectors=True,
        )
        return tuple(_stored_vector(record) for record in records)

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        await self._ensure_collection_exists(request.collection)
        await self._client.delete(
            request.collection,
            points_selector=PointIdsList(
                points=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
            ),
        )

    @override
    async def _delete_collection(self, collection: str) -> None:
        if await self._client.collection_exists(collection):
            await self._client.delete_collection(collection)
        await self._client.delete(
            CATALOG_NAME, points_selector=PointIdsList(points=[stable_point_id(collection)])
        )

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        catalog_entry = await self._catalog_entry(collection)
        if catalog_entry is None:
            return None
        chunk_count = (
            (await self._client.count(collection, exact=True)).count
            if await self._client.collection_exists(collection)
            else 0
        )
        return VectorCollection(
            name=collection,
            chunk_count=chunk_count,
            manifest=manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD)),
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = await self._catalog_entry(collection)
        if catalog_entry is None:
            return None
        return manifest_from_json(collection, catalog_entry.get(CATALOG_MANIFEST_FIELD))

    @override
    async def _list_collections(self) -> Sequence[str]:
        return [
            str((record.payload or {})[CATALOG_NAME_FIELD])
            async for record in self._scroll(CATALOG_NAME)
        ]

    async def _ensure_catalog(self) -> None:
        if await self._client.collection_exists(CATALOG_NAME):
            return
        try:
            await self._client.create_collection(
                CATALOG_NAME,
                vectors_config=VectorParams(size=CATALOG_VECTOR_SIZE, distance=Distance.DOT),
            )
        except UnexpectedResponse as error:
            # Another server that started at the same time created it first.
            if error.status_code != HTTPStatus.CONFLICT:
                raise

    async def _ensure_collection_exists(self, collection: str) -> None:
        if not await self._client.collection_exists(collection):
            raise CollectionNotFoundError(collection=collection)

    async def _ensure_chunk_collection(
        self, collection: str, dimensions: int, quantization: VectorQuantization
    ) -> None:
        if not await self._client.collection_exists(collection):
            await self._client.create_collection(
                collection,
                vectors_config=VectorParams(size=dimensions, distance=Distance.COSINE),
                quantization_config=QUANTIZATION_CONFIGS.get(quantization),
            )
        indexed_fields = (await self._client.get_collection(collection)).payload_schema
        for field_name, field_schema in PAYLOAD_INDEXES.items():
            if field_name not in indexed_fields:
                await self._client.create_payload_index(
                    collection, field_name, field_schema=field_schema
                )

    async def _upsert_points(self, request: VectorUpsertRequest) -> None:
        stored_pairs = tuple(zip(request.chunks, request.vectors, strict=True))
        for batch in batched(stored_pairs, UPSERT_BATCH_SIZE):
            points = [
                PointStruct(
                    id=stable_point_id(chunk.chunk_id),
                    vector=list(vector),
                    payload=_chunk_payload(chunk),
                )
                for chunk, vector in batch
            ]
            await self._client.upsert(request.collection, points=points)

    async def _catalog_entry(self, collection: str) -> JsonObject | None:
        records = await self._client.retrieve(
            CATALOG_NAME, ids=[stable_point_id(collection)], with_payload=True
        )
        return records[0].payload if records else None

    async def _write_catalog_entry(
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
        await self._client.upsert(CATALOG_NAME, points=[catalog_point])

    async def _scroll(
        self, collection: str, scroll_filter: Filter | None = None
    ) -> AsyncIterator[Record]:
        next_offset = None
        while True:
            records, next_offset = await self._client.scroll(
                collection,
                scroll_filter=scroll_filter,
                limit=SCROLL_PAGE_SIZE,
                offset=next_offset,
                with_payload=True,
                with_vectors=False,
            )
            for record in records:
                yield record
            if next_offset is None:
                return
