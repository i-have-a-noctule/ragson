# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
import json
from collections.abc import Generator, Iterator, Mapping, Sequence
from contextlib import contextmanager, suppress
from typing import Any, ClassVar, override

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter, root_folder_of
from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_MANIFEST_FIELD,
    manifest_from_json,
    stable_point_id,
)
from ragson_sdk.vector_stores.errors import (
    ChunkTooLargeError,
    CollectionNotFoundError,
    FilterableMetadataTooLargeError,
    VectorStoreOperationError,
)
from ragson_sdk.vector_stores.records import (
    CONCEPT_TYPE_FIELD,
    ROOT_FOLDER_FIELD,
    STALE_AFTER_TIMESTAMP_FIELD,
    STATUS_FIELD,
    TAGS_FIELD,
    TRUST_TIER_FIELD,
    allowed_values_by_field,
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

SERVICE_NAME = "s3vectors"
STORE_LABEL = "AWS S3 Vectors"
MAXIMUM_METADATA_BYTES = 40 * 1024
MAXIMUM_FILTERABLE_METADATA_BYTES = 2 * 1024
CLIENT_CONFIG = Config(
    connect_timeout=10, read_timeout=30, retries={"mode": "standard", "total_max_attempts": 5}
)
# AWS accepts 500 vectors and 20 MiB in one call; 4,096 dimensions take about 80 KB as JSON.
WRITE_BATCH_SIZE = 100
GET_BATCH_SIZE = 100
DELETE_BATCH_SIZE = 500
LIST_PAGE_SIZE = 1000
CATALOG_INDEX = "rag-collection-catalog"
CATALOG_VECTOR = [1.0]
CHUNK_FIELD = "chunk_json"
NOT_FOUND_CODE = "NotFoundException"
ALREADY_EXISTS_CODE = "ConflictException"


def index_name_of(collection: str) -> str:
    """AWS accepts no underscore. Two collections never collide, because none has a hyphen."""
    return collection.replace("_", "-")


def _error_code(error: ClientError) -> str:
    response: Mapping[str, Any] = error.response
    return response["Error"]["Code"]


@contextmanager
def _existing_collection(collection: str) -> Generator[None, None, None]:
    try:
        yield
    except ClientError as error:
        if _error_code(error) == NOT_FOUND_CODE:
            raise CollectionNotFoundError(collection=collection) from error
        raise


def _chunk_metadata(chunk: Chunk) -> JsonObject:
    concept = chunk.concept
    metadata: JsonObject = {
        STATUS_FIELD: concept.status,
        TRUST_TIER_FIELD: concept.trust_tier,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(concept),
        CHUNK_FIELD: chunk.model_dump_json(),
    }
    if concept.concept_type is not None:
        metadata[CONCEPT_TYPE_FIELD] = concept.concept_type
    # AWS rejects an empty list as a metadata value.
    if concept.tags:
        metadata[TAGS_FIELD] = list(concept.tags)
    return metadata


def _size_in_bytes(metadata: JsonObject) -> int:
    """AWS counts the compact JSON of the metadata."""
    return len(json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode())


def ensure_within_limits(chunk: Chunk) -> None:
    metadata = _chunk_metadata(chunk)
    filterable_size = _size_in_bytes(
        {field_name: value for field_name, value in metadata.items() if field_name != CHUNK_FIELD}
    )
    if filterable_size > MAXIMUM_FILTERABLE_METADATA_BYTES:
        raise FilterableMetadataTooLargeError(
            store=STORE_LABEL,
            chunk_id=chunk.chunk_id,
            concept_path=chunk.concept_path,
            size_bytes=filterable_size,
            limit_bytes=MAXIMUM_FILTERABLE_METADATA_BYTES,
        )
    total_size = _size_in_bytes(metadata)
    if total_size > MAXIMUM_METADATA_BYTES:
        raise ChunkTooLargeError(
            store=STORE_LABEL,
            chunk_id=chunk.chunk_id,
            concept_path=chunk.concept_path,
            size_bytes=total_size,
            limit_bytes=MAXIMUM_METADATA_BYTES,
        )


def _chunk_from_vector(stored_vector: Mapping[str, Any]) -> Chunk:
    return Chunk.model_validate_json(stored_vector["metadata"][CHUNK_FIELD])


def _metadata_filter(concept_filter: ConceptFilter) -> JsonObject:
    conditions: list[JsonValue] = [
        {field_name: {"$in": list(allowed_values)}}
        for field_name, allowed_values in allowed_values_by_field(concept_filter).items()
    ]
    if concept_filter.exclude_stale:
        conditions.append({STALE_AFTER_TIMESTAMP_FIELD: {"$gt": current_timestamp()}})
    return {"$and": conditions}


def _stored_vector(stored_vector: Mapping[str, Any]) -> StoredVector:
    return StoredVector(
        chunk=_chunk_from_vector(stored_vector), vector=tuple(stored_vector["data"]["float32"])
    )


class S3VectorsVectorStore(VectorStore):
    """One vector index per collection, in a vector bucket that already exists."""

    name: ClassVar[VectorStoreName] = VectorStoreName.S3_VECTORS
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (ClientError, BotoCoreError)

    def __init__(
        self,
        *,
        bucket: str,
        region_name: str,
        access_key_id: str | None = None,
        secret_access_key: str | None = None,
        session_token: str | None = None,
        profile_name: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._bucket = bucket
        with self._vendor_errors_wrapped("connect", VectorStoreOperationError):
            session = boto3.Session(
                aws_access_key_id=access_key_id,
                aws_secret_access_key=secret_access_key,
                aws_session_token=session_token,
                region_name=region_name,
                profile_name=profile_name,
            )
            # boto3 builds the operations at run time, so the client has no static type.
            self._client: Any = session.client(SERVICE_NAME, config=CLIENT_CONFIG)
            try:
                self._ensure_index(
                    CATALOG_INDEX,
                    dimensions=len(CATALOG_VECTOR),
                    unfiltered_field=CATALOG_MANIFEST_FIELD,
                )
            except self.vendor_errors:
                self._client.close()
                raise

    @override
    def _ping(self) -> bool:
        self._client.get_vector_bucket(vectorBucketName=self._bucket)
        return True

    @override
    def _server_version(self) -> str | None:
        return None

    @override
    def _close(self) -> None:
        self._client.close()

    @override
    def _ensure_accepts(self, chunk: Chunk) -> None:
        ensure_within_limits(chunk)

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        dimensions = request.collection_dimensions
        if dimensions is None:
            return
        index_name = index_name_of(request.collection)
        # A filterable chunk would pass the 2 KB limit of filterable metadata, and AWS accepts
        # no change of this setting after the index exists.
        self._ensure_index(index_name, dimensions=dimensions, unfiltered_field=CHUNK_FIELD)
        vectors = [
            {
                "key": stable_point_id(chunk.chunk_id),
                "data": {"float32": list(vector)},
                "metadata": _chunk_metadata(chunk),
            }
            for chunk, vector in zip(request.chunks, request.vectors, strict=True)
        ]
        for batch in batched(vectors, WRITE_BATCH_SIZE):
            self._client.put_vectors(
                vectorBucketName=self._bucket, indexName=index_name, vectors=list(batch)
            )
        manifest = request.manifest
        if manifest is not None or self._catalog_entry(request.collection) is None:
            self._write_catalog_entry(request.collection, manifest)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        with _existing_collection(request.collection):
            return tuple(
                VectorMatch(
                    chunk=_chunk_from_vector(nearest), cosine_similarity=1.0 - nearest["distance"]
                )
                for nearest in self._nearest_vectors(request)
            )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        stored_chunks = tuple(
            _chunk_from_vector(stored_vector)
            for stored_vector in self._vectors_of_collection(request.collection, with_metadata=True)
        )
        if request.concept_paths is None:
            return stored_chunks
        # AWS filters metadata only beside a query vector, so a lookup by path reads every chunk.
        wanted_paths = set(request.concept_paths)
        return tuple(chunk for chunk in stored_chunks if chunk.concept_path in wanted_paths)

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return tuple(
            _stored_vector(stored_vector)
            for stored_vector in self._vectors_of_collection(
                collection, with_metadata=True, with_data=True
            )
        )

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        with _existing_collection(request.collection):
            return tuple(
                _stored_vector(stored_vector)
                for key_batch in batched(request.chunk_ids, GET_BATCH_SIZE)
                for stored_vector in self._client.get_vectors(
                    vectorBucketName=self._bucket,
                    indexName=index_name_of(request.collection),
                    keys=[stable_point_id(chunk_id) for chunk_id in key_batch],
                    returnData=True,
                    returnMetadata=True,
                )["vectors"]
            )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        with _existing_collection(request.collection):
            for batch in batched(request.chunk_ids, DELETE_BATCH_SIZE):
                self._client.delete_vectors(
                    vectorBucketName=self._bucket,
                    indexName=index_name_of(request.collection),
                    keys=[stable_point_id(chunk_id) for chunk_id in batch],
                )

    @override
    def _delete_collection(self, collection: str) -> None:
        with suppress(CollectionNotFoundError), _existing_collection(collection):
            self._client.delete_index(
                vectorBucketName=self._bucket, indexName=index_name_of(collection)
            )
        self._client.delete_vectors(
            vectorBucketName=self._bucket, indexName=CATALOG_INDEX, keys=[collection]
        )

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        manifest = self._read_manifest(collection)
        chunk_count = sum(1 for _ in self._vectors_of_collection(collection))
        return VectorCollection(name=collection, chunk_count=chunk_count, manifest=manifest)

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = self._catalog_entry(collection)
        if catalog_entry is None:
            raise CollectionNotFoundError(collection=collection)
        stored_metadata: Mapping[str, object] = catalog_entry.get("metadata", {})
        return manifest_from_json(collection, stored_metadata.get(CATALOG_MANIFEST_FIELD))

    @override
    def _list_collections(self) -> Sequence[str]:
        return [str(entry["key"]) for entry in self._vectors_of_index(CATALOG_INDEX)]

    def _ensure_index(self, index_name: str, *, dimensions: int, unfiltered_field: str) -> None:
        try:
            self._client.get_index(vectorBucketName=self._bucket, indexName=index_name)
        except ClientError as error:
            if _error_code(error) != NOT_FOUND_CODE:
                raise
            self._create_index(index_name, dimensions=dimensions, unfiltered_field=unfiltered_field)

    def _create_index(self, index_name: str, *, dimensions: int, unfiltered_field: str) -> None:
        try:
            self._client.create_index(
                vectorBucketName=self._bucket,
                indexName=index_name,
                dataType="float32",
                dimension=dimensions,
                distanceMetric="cosine",
                metadataConfiguration={"nonFilterableMetadataKeys": [unfiltered_field]},
            )
        except ClientError as error:
            was_created_meanwhile = _error_code(error) == ALREADY_EXISTS_CODE
            if not was_created_meanwhile:
                raise

    def _nearest_vectors(self, request: VectorQueryRequest) -> Iterator[Mapping[str, Any]]:
        query: dict[str, Any] = {
            "vectorBucketName": self._bucket,
            "indexName": index_name_of(request.collection),
            "queryVector": {"float32": list(request.vector)},
            "topK": request.top_k,
            # Applies the filter before `topK`. A bucket made before 2026-09-30 uses the classic
            # mode by default, which can return fewer passages than asked.
            "queryMode": "ENHANCED",
            "returnMetadata": True,
            "returnDistance": True,
        }
        if request.concept_filter is not None:
            query["filter"] = _metadata_filter(request.concept_filter)
        for page in self._client.get_paginator("query_vectors").paginate(**query):
            yield from page["vectors"]

    def _vectors_of_collection(
        self, collection: str, *, with_metadata: bool = False, with_data: bool = False
    ) -> Iterator[Mapping[str, Any]]:
        with _existing_collection(collection):
            yield from self._vectors_of_index(
                index_name_of(collection), with_metadata=with_metadata, with_data=with_data
            )

    def _vectors_of_index(
        self, index_name: str, *, with_metadata: bool = False, with_data: bool = False
    ) -> Iterator[Mapping[str, Any]]:
        pages = self._client.get_paginator("list_vectors").paginate(
            vectorBucketName=self._bucket,
            indexName=index_name,
            returnMetadata=with_metadata,
            returnData=with_data,
            PaginationConfig={"PageSize": LIST_PAGE_SIZE},
        )
        for page in pages:
            yield from page["vectors"]

    def _catalog_entry(self, collection: str) -> Mapping[str, Any] | None:
        entries = self._client.get_vectors(
            vectorBucketName=self._bucket,
            indexName=CATALOG_INDEX,
            keys=[collection],
            returnMetadata=True,
        )["vectors"]
        return entries[0] if entries else None

    def _write_catalog_entry(self, collection: str, manifest: CollectionManifest | None) -> None:
        metadata = {CATALOG_MANIFEST_FIELD: manifest.model_dump_json()} if manifest else {}
        self._client.put_vectors(
            vectorBucketName=self._bucket,
            indexName=CATALOG_INDEX,
            vectors=[
                {"key": collection, "data": {"float32": CATALOG_VECTOR}, "metadata": metadata}
            ],
        )
