# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
from collections.abc import Generator, Iterator, Mapping, Sequence
from contextlib import contextmanager
from typing import Any, ClassVar, Literal, override

import grpc
from pydantic import JsonValue
from pymilvus import CollectionSchema, DataType, MilvusClient, MilvusException

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter, root_folder_of
from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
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
    current_timestamp,
    stale_after_timestamp,
)
from ragson_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
    CollectionManifest,
    StoredVector,
    VectorCollection,
    VectorMatch,
    VectorQueryRequest,
    VectorStoreName,
    VectorUpsertRequest,
)

# The client keeps no deadline of its own after it connects, so every call passes this one.
REQUEST_TIMEOUT_SECONDS = 60
WRITE_BATCH_SIZE = 128
READ_BATCH_SIZE = 256
COLLECTION_NOT_FOUND_CODE = 100
VERSION_PREFIX = "v"
ID_FIELD = "id"
VECTOR_FIELD = "vector"
CHUNK_FIELD = "chunk_json_parts"
COUNT_FIELD = "count(*)"
ID_LENGTH = 36
MAXIMUM_TEXT_LENGTH = 65_535
MAXIMUM_ARRAY_ITEMS = 4096
# A text field holds 65,535 bytes and a long section needs more, so a chunk is a list of parts.
# A character takes at most four bytes in UTF-8.
CHUNK_PART_CHARACTERS = MAXIMUM_TEXT_LENGTH // 4
# HNSW with no quantization, so a comparison shows the store and not a compressed vector.
HNSW_PARAMETERS = {"M": 16, "efConstruction": 100}
MINIMUM_SEARCH_WIDTH = 128
# Milvus needs a vector of at least two dimensions in every collection.
CATALOG_VECTOR = [1.0, 0.0]

# `Strong` waits for the clock of the server, which would show as search latency in an experiment.
# `Session` already returns every write of this process.
Consistency = Literal["Session", "Strong"]
WRITE_VISIBLE: Consistency = "Session"
EVERY_WRITE: Consistency = "Strong"


def _keyed_schema() -> CollectionSchema:
    schema = MilvusClient.create_schema(auto_id=False, enable_dynamic_field=False)
    schema.add_field(ID_FIELD, DataType.VARCHAR, is_primary=True, max_length=ID_LENGTH)
    return schema


def _add_text_field(schema: CollectionSchema, field_name: str, *, nullable: bool = False) -> None:
    schema.add_field(
        field_name, DataType.VARCHAR, max_length=MAXIMUM_TEXT_LENGTH, nullable=nullable
    )


def _add_text_list_field(schema: CollectionSchema, field_name: str) -> None:
    schema.add_field(
        field_name,
        DataType.ARRAY,
        element_type=DataType.VARCHAR,
        max_capacity=MAXIMUM_ARRAY_ITEMS,
        max_length=MAXIMUM_TEXT_LENGTH,
    )


def _catalog_schema() -> CollectionSchema:
    schema = _keyed_schema()
    schema.add_field(VECTOR_FIELD, DataType.FLOAT_VECTOR, dim=len(CATALOG_VECTOR))
    _add_text_field(schema, CATALOG_NAME_FIELD)
    _add_text_field(schema, CATALOG_MANIFEST_FIELD, nullable=True)
    return schema


def _chunk_schema(dimensions: int) -> CollectionSchema:
    schema = _keyed_schema()
    schema.add_field(VECTOR_FIELD, DataType.FLOAT_VECTOR, dim=dimensions)
    for field_name in (CONCEPT_PATH_FIELD, STATUS_FIELD, TRUST_TIER_FIELD, ROOT_FOLDER_FIELD):
        _add_text_field(schema, field_name)
    _add_text_field(schema, CONCEPT_TYPE_FIELD, nullable=True)
    _add_text_list_field(schema, TAGS_FIELD)
    _add_text_list_field(schema, CHUNK_FIELD)
    schema.add_field(STALE_AFTER_TIMESTAMP_FIELD, DataType.DOUBLE)
    return schema


def _chunk_parts(chunk: Chunk) -> list[JsonValue]:
    chunk_json = chunk.model_dump_json()
    return [
        chunk_json[start : start + CHUNK_PART_CHARACTERS]
        for start in range(0, len(chunk_json), CHUNK_PART_CHARACTERS)
    ]


def _chunk_row(chunk: Chunk, vector: Sequence[float]) -> JsonObject:
    return {
        ID_FIELD: stable_point_id(chunk.chunk_id),
        VECTOR_FIELD: list(vector),
        CONCEPT_PATH_FIELD: chunk.concept_path,
        STATUS_FIELD: chunk.concept.status,
        TRUST_TIER_FIELD: chunk.concept.trust_tier,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        CONCEPT_TYPE_FIELD: chunk.concept.concept_type,
        TAGS_FIELD: list(chunk.concept.tags),
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(chunk.concept),
        CHUNK_FIELD: _chunk_parts(chunk),
    }


def _chunk_from_row(row: Mapping[str, Any]) -> Chunk:
    return Chunk.model_validate_json("".join(row[CHUNK_FIELD]))


def _filter_expression(concept_filter: ConceptFilter) -> tuple[str, JsonObject]:
    """The values travel apart from the expression, so a quote in a tag cannot change it."""
    allowed_values_by_field = {
        field_name: allowed_values
        for field_name, allowed_values in (
            (CONCEPT_TYPE_FIELD, concept_filter.concept_types),
            (STATUS_FIELD, concept_filter.statuses),
            (TRUST_TIER_FIELD, concept_filter.trust_tiers),
            (ROOT_FOLDER_FIELD, concept_filter.root_folders),
            (TAGS_FIELD, concept_filter.tags),
        )
        if allowed_values
    }
    conditions = [
        f"ARRAY_CONTAINS_ANY({field_name}, {{{field_name}}})"
        if field_name == TAGS_FIELD
        else f"{field_name} in {{{field_name}}}"
        for field_name in allowed_values_by_field
    ]
    parameters: JsonObject = {
        field_name: list(allowed_values)
        for field_name, allowed_values in allowed_values_by_field.items()
    }
    if concept_filter.exclude_stale:
        conditions.append(f"{STALE_AFTER_TIMESTAMP_FIELD} > {{{STALE_AFTER_TIMESTAMP_FIELD}}}")
        parameters[STALE_AFTER_TIMESTAMP_FIELD] = current_timestamp()
    return " and ".join(conditions), parameters


@contextmanager
def _existing_collection(collection: str) -> Generator[None, None, None]:
    try:
        yield
    except MilvusException as error:
        if error.code == COLLECTION_NOT_FOUND_CODE:
            raise CollectionNotFoundError(collection=collection) from error
        raise


class MilvusVectorStore(VectorStore):
    name: ClassVar[VectorStoreName] = VectorStoreName.MILVUS
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (MilvusException, grpc.RpcError)

    def __init__(
        self, *, url: str, token: str | None = None, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._client = MilvusClient(uri=url, token=token or "", timeout=REQUEST_TIMEOUT_SECONDS)
        except self.vendor_errors as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error
        try:
            self._ensure_collection(CATALOG_NAME, _catalog_schema())
        except self.vendor_errors as error:
            self._client.close()
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    def _ping(self) -> bool:
        return bool(self._client.get_server_version(timeout=REQUEST_TIMEOUT_SECONDS))

    @override
    def _server_version(self) -> str | None:
        return str(self._client.get_server_version()).removeprefix(VERSION_PREFIX)

    @override
    def _close(self) -> None:
        self._client.close()

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        dimensions = _collection_dimensions(request)
        if dimensions is None:
            return
        self._ensure_collection(request.collection, _chunk_schema(dimensions))
        rows = [
            _chunk_row(chunk, vector)
            for chunk, vector in zip(request.chunks, request.vectors, strict=True)
        ]
        for batch in batched(rows, WRITE_BATCH_SIZE):
            self._client.upsert(request.collection, list(batch), timeout=REQUEST_TIMEOUT_SECONDS)
        manifest = request.manifest
        if manifest is not None or self._catalog_entry(request.collection) is None:
            self._write_catalog_entry(request.collection, manifest)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        expression, parameters = (
            _filter_expression(request.concept_filter) if request.concept_filter else ("", {})
        )
        search_width = max(MINIMUM_SEARCH_WIDTH, request.top_k)
        with _existing_collection(request.collection):
            (hits,) = self._client.search(
                request.collection,
                data=[list(request.vector)],
                filter=expression,
                filter_params=parameters,
                limit=request.top_k,
                output_fields=[CHUNK_FIELD],
                search_params={"params": {"ef": search_width}},
                timeout=REQUEST_TIMEOUT_SECONDS,
                consistency_level=WRITE_VISIBLE,
            )
        return tuple(
            VectorMatch(chunk=_chunk_from_row(hit["entity"]), cosine_similarity=hit["distance"])
            for hit in hits
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        if request.concept_paths is None:
            rows = self._rows(request.collection, [CHUNK_FIELD])
        else:
            rows = self._rows(
                request.collection,
                [CHUNK_FIELD],
                expression=f"{CONCEPT_PATH_FIELD} in {{{CONCEPT_PATH_FIELD}}}",
                parameters={CONCEPT_PATH_FIELD: list(request.concept_paths)},
            )
        return tuple(_chunk_from_row(row) for row in rows)

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return tuple(
            StoredVector(
                chunk=_chunk_from_row(row),
                vector=tuple(float(component) for component in row[VECTOR_FIELD]),
            )
            for row in self._rows(collection, [CHUNK_FIELD, VECTOR_FIELD])
        )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        with _existing_collection(request.collection):
            self._client.delete(
                request.collection,
                ids=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids],
                timeout=REQUEST_TIMEOUT_SECONDS,
            )

    @override
    def _delete_collection(self, collection: str) -> None:
        self._client.drop_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)
        self._client.delete(
            CATALOG_NAME, ids=[stable_point_id(collection)], timeout=REQUEST_TIMEOUT_SECONDS
        )

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        manifest = self._read_manifest(collection)
        with _existing_collection(collection):
            (counted,) = self._client.query(
                collection,
                output_fields=[COUNT_FIELD],
                consistency_level=EVERY_WRITE,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
        return VectorCollection(
            name=collection, chunk_count=int(counted[COUNT_FIELD]), manifest=manifest
        )

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = self._catalog_entry(collection)
        if catalog_entry is None:
            raise CollectionNotFoundError(collection=collection)
        return manifest_from_json(collection, catalog_entry[CATALOG_MANIFEST_FIELD])

    @override
    def _list_collections(self) -> Sequence[str]:
        return [
            str(row[CATALOG_NAME_FIELD]) for row in self._rows(CATALOG_NAME, [CATALOG_NAME_FIELD])
        ]

    def _ensure_collection(self, collection: str, schema: CollectionSchema) -> None:
        index_params = self._client.prepare_index_params()
        index_params.add_index(
            VECTOR_FIELD, index_type="HNSW", metric_type="COSINE", params=HNSW_PARAMETERS
        )
        if not bool(self._client.has_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)):
            self._client.create_collection(
                collection,
                schema=schema,
                index_params=index_params,
                consistency_level=WRITE_VISIBLE,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            return
        # The client creates, indexes and loads in three calls, so a lost connection can leave a
        # collection that nothing can read.
        if not self._client.list_indexes(collection, timeout=REQUEST_TIMEOUT_SECONDS):
            self._client.create_index(collection, index_params, timeout=REQUEST_TIMEOUT_SECONDS)
        self._client.load_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)

    def _catalog_entry(self, collection: str) -> Mapping[str, object] | None:
        entries = self._client.get(
            CATALOG_NAME,
            ids=[stable_point_id(collection)],
            output_fields=[CATALOG_MANIFEST_FIELD],
            consistency_level=WRITE_VISIBLE,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        return entries[0] if entries else None

    def _write_catalog_entry(self, collection: str, manifest: CollectionManifest | None) -> None:
        self._client.upsert(
            CATALOG_NAME,
            [
                {
                    ID_FIELD: stable_point_id(collection),
                    VECTOR_FIELD: CATALOG_VECTOR,
                    CATALOG_NAME_FIELD: collection,
                    CATALOG_MANIFEST_FIELD: manifest.model_dump_json() if manifest else None,
                }
            ],
            timeout=REQUEST_TIMEOUT_SECONDS,
        )

    def _rows(
        self,
        collection: str,
        output_fields: list[str],
        *,
        expression: str = "",
        parameters: JsonObject | None = None,
    ) -> Iterator[Mapping[str, Any]]:
        # The client logs a missing collection as an error, and every first ingestion reads one.
        if not bool(self._client.has_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)):
            raise CollectionNotFoundError(collection=collection)
        with _existing_collection(collection):
            # The iterator takes the values as `expr_params`; `filter_params` only works elsewhere.
            pages = self._client.query_iterator(
                collection,
                batch_size=READ_BATCH_SIZE,
                filter=expression,
                output_fields=output_fields,
                consistency_level=EVERY_WRITE,
                timeout=REQUEST_TIMEOUT_SECONDS,
                expr_params=parameters or {},
            )
            try:
                while page := pages.next():
                    yield from page
            finally:
                pages.close()


def _collection_dimensions(request: VectorUpsertRequest) -> int | None:
    if request.vectors:
        return len(request.vectors[0])
    return request.manifest.embedding_dimensions if request.manifest else None
