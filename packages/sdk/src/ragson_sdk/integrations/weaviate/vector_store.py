# pyright: reportUnknownMemberType=false, reportUnknownArgumentType=false
import json
from collections.abc import Sequence
from typing import override
from urllib.parse import urlsplit

import weaviate
from pydantic import TypeAdapter
from weaviate.classes.config import Configure, DataType, Property, Tokenization, VectorDistances
from weaviate.classes.init import Auth
from weaviate.classes.query import Filter, FilterReturn, MetadataQuery
from weaviate.collections import Collection
from weaviate.collections.classes.internal import Object
from weaviate.collections.classes.types import WeaviateField, WeaviateProperties
from weaviate.exceptions import WeaviateBaseError
from weaviate.util import generate_uuid5

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter, root_folder_of
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_DIMENSIONS_FIELD,
    CATALOG_MANIFEST_FIELD,
    CATALOG_NAME,
    CATALOG_NAME_FIELD,
    manifest_from_json,
)
from ragson_sdk.vector_stores.errors import (
    CollectionNotFoundError,
    VectorStoreOperationError,
    VectorStoreWriteError,
)
from ragson_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    HEADING_PATH_FIELD,
    KNOWLEDGE_BASE_ID_FIELD,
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
    stale_after_timestamp,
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

COLLECTION_NAME_PREFIX = "Rag_"
HTTPS_SCHEME = "https"
DEFAULT_HTTP_PORT = 80
DEFAULT_HTTPS_PORT = 443
UPSERT_BATCH_SIZE = 100
FETCH_PAGE_SIZE = 500
CHUNK_ID_FIELD = "chunk_id"
TEXT_FIELD = "text"
TITLE_FIELD = "title"
CHUNK_RECORD_FIELD = "metadata_json"
# Self-provided vectors created without a name live under Weaviate's "default" name.
DEFAULT_VECTOR_NAME = "default"
CONCEPT_FILTER_PROPERTIES = [
    Property(name=CONCEPT_TYPE_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=STATUS_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=TRUST_TIER_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=ROOT_FOLDER_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=TAGS_FIELD, data_type=DataType.TEXT_ARRAY, tokenization=Tokenization.FIELD),
    Property(name=STALE_AFTER_TIMESTAMP_FIELD, data_type=DataType.NUMBER),
]
CHUNK_PROPERTIES = [
    Property(name=CHUNK_ID_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=TEXT_FIELD, data_type=DataType.TEXT),
    Property(name=CONCEPT_PATH_FIELD, data_type=DataType.TEXT, tokenization=Tokenization.FIELD),
    Property(name=KNOWLEDGE_BASE_ID_FIELD, data_type=DataType.TEXT),
    Property(name=HEADING_PATH_FIELD, data_type=DataType.TEXT),
    Property(name=TITLE_FIELD, data_type=DataType.TEXT),
    Property(name=CHUNK_RECORD_FIELD, data_type=DataType.TEXT),
    *CONCEPT_FILTER_PROPERTIES,
]
CATALOG_PROPERTIES = [
    Property(name=CATALOG_NAME_FIELD, data_type=DataType.TEXT),
    Property(name=CATALOG_MANIFEST_FIELD, data_type=DataType.TEXT),
    Property(name=CATALOG_DIMENSIONS_FIELD, data_type=DataType.INT),
]

record_fields_adapter = TypeAdapter(dict[str, RecordFieldValue])


def weaviate_collection_name(collection: str) -> str:
    return f"{COLLECTION_NAME_PREFIX}{collection}"


def _chunk_properties(chunk: Chunk) -> dict[str, WeaviateField]:
    record = chunk_to_record(chunk)
    return {
        CHUNK_ID_FIELD: record.chunk_id,
        TEXT_FIELD: record.text,
        CONCEPT_PATH_FIELD: chunk.concept_path,
        KNOWLEDGE_BASE_ID_FIELD: chunk.knowledge_base_id,
        HEADING_PATH_FIELD: chunk.heading_path,
        TITLE_FIELD: chunk.concept.title,
        CHUNK_RECORD_FIELD: json.dumps(record.fields),
        CONCEPT_TYPE_FIELD: chunk.concept.concept_type,
        STATUS_FIELD: chunk.concept.status,
        TRUST_TIER_FIELD: chunk.concept.trust_tier,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        TAGS_FIELD: list(chunk.concept.tags),
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(chunk.concept),
    }


def _concept_filter(concept_filter: ConceptFilter) -> FilterReturn:
    conditions = [
        Filter.by_property(property_name).contains_any(list(allowed_values))
        for property_name, allowed_values in (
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
            Filter.by_property(STALE_AFTER_TIMESTAMP_FIELD).greater_than(current_timestamp())
        )
    return Filter.all_of(conditions)


def _chunk_from_object(stored_object: Object[WeaviateProperties, None]) -> Chunk:
    properties = stored_object.properties
    return chunk_from_record(
        StoredChunkRecord(
            chunk_id=str(properties[CHUNK_ID_FIELD]),
            text=str(properties[TEXT_FIELD]),
            fields=record_fields_adapter.validate_json(str(properties[CHUNK_RECORD_FIELD])),
        )
    )


def _stored_vector(stored_object: Object[WeaviateProperties, None]) -> StoredVector:
    stored_vector = stored_object.vector.get(DEFAULT_VECTOR_NAME)
    dense_components = (
        [component for component in stored_vector if isinstance(component, float)]
        if stored_vector is not None
        else []
    )
    if stored_vector is None or len(dense_components) != len(stored_vector):
        raise VectorStoreOperationError(
            client="WeaviateVectorStore",
            operation="copy_collection",
            cause=f"object {stored_object.uuid} has no single dense vector",
        )
    return StoredVector(chunk=_chunk_from_object(stored_object), vector=tuple(dense_components))


def _cosine_similarity(stored_object: Object[WeaviateProperties, None]) -> float:
    distance = stored_object.metadata.distance
    if distance is None:
        raise VectorStoreOperationError(
            client="WeaviateVectorStore", operation="query", cause="match returned no distance"
        )
    return 1.0 - distance


def _connect(url: str, grpc_port: int, api_key: str | None) -> weaviate.WeaviateClient:
    parsed_url = urlsplit(url)
    is_secure = parsed_url.scheme == HTTPS_SCHEME
    host = parsed_url.hostname or ""
    return weaviate.connect_to_custom(
        http_host=host,
        http_port=parsed_url.port or (DEFAULT_HTTPS_PORT if is_secure else DEFAULT_HTTP_PORT),
        http_secure=is_secure,
        grpc_host=host,
        grpc_port=grpc_port,
        grpc_secure=is_secure,
        auth_credentials=Auth.api_key(api_key) if api_key else None,
    )


class WeaviateVectorStore(VectorStore):
    name = VectorStoreName.WEAVIATE
    vendor_errors = (WeaviateBaseError,)

    def __init__(
        self,
        *,
        url: str,
        grpc_port: int,
        api_key: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._client = _connect(url, grpc_port, api_key)
        except self.vendor_errors as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error
        catalog_name = weaviate_collection_name(CATALOG_NAME)
        try:
            self._ensure_catalog(catalog_name)
        except self.vendor_errors as error:
            self._client.close()
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error
        self._catalog = self._client.collections.use(catalog_name)

    @override
    def _ping(self) -> bool:
        return self._client.is_ready()

    @override
    def _server_version(self) -> str | None:
        return str(self._client.get_meta()["version"])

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
            self._insert_chunks(self._chunk_collection(request.collection), request)
        self._write_catalog_entry(request.collection, stored_manifest, stored_dimensions)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        query_response = self._existing_collection(request.collection).query.near_vector(
            near_vector=list(request.vector),
            limit=request.top_k,
            filters=_concept_filter(request.concept_filter) if request.concept_filter else None,
            return_metadata=MetadataQuery(distance=True),
        )
        return tuple(
            VectorMatch(
                chunk=_chunk_from_object(stored_object),
                cosine_similarity=_cosine_similarity(stored_object),
            )
            for stored_object in query_response.objects
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        chunk_collection = self._existing_collection(request.collection)
        if request.concept_paths is None:
            return tuple(
                _chunk_from_object(stored_object) for stored_object in chunk_collection.iterator()
            )
        concept_filter = Filter.by_property(CONCEPT_PATH_FIELD).contains_any(
            list(request.concept_paths)
        )
        matched_chunks: list[Chunk] = []
        page_offset = 0
        while True:
            page_objects = chunk_collection.query.fetch_objects(
                filters=concept_filter, limit=FETCH_PAGE_SIZE, offset=page_offset
            ).objects
            matched_chunks.extend(
                _chunk_from_object(stored_object) for stored_object in page_objects
            )
            if len(page_objects) < FETCH_PAGE_SIZE:
                return tuple(matched_chunks)
            page_offset += FETCH_PAGE_SIZE

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return tuple(
            _stored_vector(stored_object)
            for stored_object in self._existing_collection(collection).iterator(include_vector=True)
        )

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        found = self._existing_collection(request.collection).query.fetch_objects(
            filters=Filter.by_id().contains_any(
                [generate_uuid5(chunk_id) for chunk_id in request.chunk_ids]
            ),
            limit=len(request.chunk_ids),
            include_vector=True,
        )
        return tuple(_stored_vector(stored_object) for stored_object in found.objects)

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        self._existing_collection(request.collection).data.delete_many(
            where=Filter.by_id().contains_any(
                [generate_uuid5(chunk_id) for chunk_id in request.chunk_ids]
            )
        )

    @override
    def _delete_collection(self, collection: str) -> None:
        self._client.collections.delete(weaviate_collection_name(collection))
        catalog_uuid = generate_uuid5(collection)
        if self._catalog.data.exists(catalog_uuid):
            self._catalog.data.delete_by_id(catalog_uuid)

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        catalog_entry = self._catalog_entry(collection)
        if catalog_entry is None:
            return None
        collection_name = weaviate_collection_name(collection)
        chunk_count = (
            self._client.collections.use(collection_name)
            .aggregate.over_all(total_count=True)
            .total_count
            if self._client.collections.exists(collection_name)
            else 0
        )
        return VectorCollection(
            name=collection,
            chunk_count=chunk_count or 0,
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
            str(catalog_object.properties[CATALOG_NAME_FIELD])
            for catalog_object in self._catalog.iterator()
        ]

    def _ensure_catalog(self, catalog_name: str) -> None:
        if self._client.collections.exists(catalog_name):
            return
        self._client.collections.create(
            catalog_name,
            properties=CATALOG_PROPERTIES,
            vector_config=Configure.Vectors.self_provided(),
        )

    def _chunk_collection(self, collection: str) -> Collection:
        collection_name = weaviate_collection_name(collection)
        if not self._client.collections.exists(collection_name):
            self._client.collections.create(
                collection_name,
                properties=CHUNK_PROPERTIES,
                vector_config=Configure.Vectors.self_provided(
                    vector_index_config=Configure.VectorIndex.hnsw(
                        distance_metric=VectorDistances.COSINE
                    )
                ),
            )
        chunk_collection = self._client.collections.use(collection_name)
        self._ensure_concept_filter_properties(chunk_collection)
        return chunk_collection

    def _ensure_concept_filter_properties(self, chunk_collection: Collection) -> None:
        existing_property_names = {
            existing_property.name for existing_property in chunk_collection.config.get().properties
        }
        for concept_property in CONCEPT_FILTER_PROPERTIES:
            if concept_property.name not in existing_property_names:
                chunk_collection.config.add_property(concept_property)

    def _existing_collection(self, collection: str) -> Collection:
        collection_name = weaviate_collection_name(collection)
        if not self._client.collections.exists(collection_name):
            raise CollectionNotFoundError(collection=collection)
        return self._client.collections.use(collection_name)

    def _insert_chunks(self, chunk_collection: Collection, request: VectorUpsertRequest) -> None:
        with chunk_collection.batch.fixed_size(batch_size=UPSERT_BATCH_SIZE) as batch:
            for chunk, vector in zip(request.chunks, request.vectors, strict=True):
                batch.add_object(
                    properties=_chunk_properties(chunk),
                    vector=list(vector),
                    uuid=generate_uuid5(chunk.chunk_id),
                )
        failed_objects = chunk_collection.batch.failed_objects
        if failed_objects:
            raise VectorStoreWriteError(
                client=type(self).__name__,
                operation="upsert",
                cause=f"rejected {len(failed_objects)} chunks: {failed_objects[0].message}",
            )

    def _catalog_entry(self, collection: str) -> WeaviateProperties | None:
        catalog_object = self._catalog.query.fetch_object_by_id(generate_uuid5(collection))
        return catalog_object.properties if catalog_object else None

    def _write_catalog_entry(
        self, collection: str, manifest_json: WeaviateField, dimensions: WeaviateField
    ) -> None:
        catalog_uuid = generate_uuid5(collection)
        catalog_properties: dict[str, WeaviateField] = {
            CATALOG_NAME_FIELD: collection,
            CATALOG_MANIFEST_FIELD: manifest_json,
            CATALOG_DIMENSIONS_FIELD: dimensions,
        }
        if self._catalog.data.exists(catalog_uuid):
            self._catalog.data.replace(uuid=catalog_uuid, properties=catalog_properties)
            return
        self._catalog.data.insert(properties=catalog_properties, uuid=catalog_uuid)
