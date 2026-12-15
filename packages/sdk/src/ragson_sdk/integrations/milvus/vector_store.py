# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
from collections.abc import AsyncIterator, Generator, Mapping, Sequence
from contextlib import contextmanager
from typing import Any, ClassVar, Final, Literal, override

import grpc
from pydantic import JsonValue
from pymilvus import AsyncMilvusClient, CollectionSchema, DataType, MilvusException

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.batching import batched
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_MANIFEST_FIELD,
    CATALOG_NAME,
    CATALOG_NAME_FIELD,
    manifest_from_json,
    stable_point_id,
)
from ragson_sdk.vector_stores.errors import CollectionNotFoundError
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT, RESCORE_OVERSAMPLING
from ragson_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    ROOT_FOLDER_FIELD,
    STALE_AFTER_TIMESTAMP_FIELD,
    STATUS_FIELD,
    TAGS_FIELD,
    TRUST_TIER_FIELD,
    allowed_values_by_field,
    current_timestamp,
    filterable_fields_of,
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
LAST_ID = "last_id"
BEFORE_EVERY_ID = ""
# Makes every page hold the lowest keys that are left, also over several segments. The sync client
# sends `iterator` too, but with it the server ignores `Strong` and a page can miss new rows.
PAGE_IN_KEY_ORDER: Final[dict[str, Any]] = {"reduce_stop_for_best": "True"}
MAXIMUM_TEXT_LENGTH = 65_535
MAXIMUM_ARRAY_ITEMS = 4096
# A text field holds 65,535 bytes and a long section needs more, so a chunk is a list of parts.
# A character takes at most four bytes in UTF-8.
CHUNK_PART_CHARACTERS = MAXIMUM_TEXT_LENGTH // 4
HNSW_PARAMETERS = {"M": 16, "efConstruction": 100}
MINIMUM_SEARCH_WIDTH = 128
# `refine` keeps the float32 vectors in the index, and every search scores its best matches again.
REFINE_PARAMETERS = {"refine": True, "refine_type": "FP32"}
CLUSTER_COUNT = 128
SEARCHED_CLUSTER_COUNT = 64
INDEX_TYPES = {
    VectorQuantization.NONE: "HNSW",
    VectorQuantization.INT8: "HNSW_SQ",
    VectorQuantization.BINARY: "IVF_RABITQ",
}
INDEX_PARAMETERS: dict[VectorQuantization, JsonObject] = {
    VectorQuantization.NONE: {**HNSW_PARAMETERS},
    VectorQuantization.INT8: {**HNSW_PARAMETERS, "sq_type": "SQ8", **REFINE_PARAMETERS},
    VectorQuantization.BINARY: {"nlist": CLUSTER_COUNT, **REFINE_PARAMETERS},
}
# Milvus needs a vector of at least two dimensions in every collection.
CATALOG_VECTOR = [1.0, 0.0]

# `Strong` waits for the clock of the server, which would show as search latency in an experiment.
# `Session` already returns every write of this process.
Consistency = Literal["Session", "Strong"]
WRITE_VISIBLE: Consistency = "Session"
EVERY_WRITE: Consistency = "Strong"


def _keyed_schema() -> CollectionSchema:
    schema = AsyncMilvusClient.create_schema(auto_id=False, enable_dynamic_field=False)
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
        **filterable_fields_of(chunk),
        CHUNK_FIELD: _chunk_parts(chunk),
    }


def _chunk_from_row(row: Mapping[str, Any]) -> Chunk:
    return Chunk.model_validate_json("".join(row[CHUNK_FIELD]))


def _filter_expression(concept_filter: ConceptFilter) -> tuple[str, JsonObject]:
    """The values travel apart from the expression, so a quote in a tag cannot change it."""
    constrained_fields = allowed_values_by_field(concept_filter)
    conditions = [
        f"ARRAY_CONTAINS_ANY({field_name}, {{{field_name}}})"
        if field_name == TAGS_FIELD
        else f"{field_name} in {{{field_name}}}"
        for field_name in constrained_fields
    ]
    parameters: JsonObject = {
        field_name: list(allowed_values)
        for field_name, allowed_values in constrained_fields.items()
    }
    if concept_filter.exclude_stale:
        conditions.append(f"{STALE_AFTER_TIMESTAMP_FIELD} > {{{STALE_AFTER_TIMESTAMP_FIELD}}}")
        parameters[STALE_AFTER_TIMESTAMP_FIELD] = current_timestamp()
    return " and ".join(conditions), parameters


def _search_parameters(request: VectorQueryRequest) -> JsonObject:
    search_width = max(MINIMUM_SEARCH_WIDTH, request.top_k)
    match request.quantization:
        case VectorQuantization.NONE:
            return {"ef": search_width}
        case VectorQuantization.INT8:
            return {"ef": search_width, "refine_k": RESCORE_OVERSAMPLING}
        case VectorQuantization.BINARY:
            return {"nprobe": SEARCHED_CLUSTER_COUNT, "refine_k": RESCORE_OVERSAMPLING}


@contextmanager
def _existing_collection(collection: str) -> Generator[None, None, None]:
    try:
        yield
    except MilvusException as error:
        if error.code == COLLECTION_NOT_FOUND_CODE:
            raise CollectionNotFoundError(collection=collection) from error
        raise


def _stored_vector(row: Mapping[str, Any]) -> StoredVector:
    return StoredVector(
        chunk=_chunk_from_row(row),
        vector=tuple(float(component) for component in row[VECTOR_FIELD]),
    )


class MilvusVectorStore(VectorStore):
    name: ClassVar[VectorStoreName] = VectorStoreName.MILVUS
    quantization_support = QUANTIZATION_SUPPORT[VectorStoreName.MILVUS]
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (MilvusException, grpc.RpcError)

    def __init__(
        self, *, url: str, token: str | None = None, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        # The constructor refuses a malformed URL with a vendor error.
        with self._vendor_errors_wrapped("connect", self.operation_error):
            self._client = AsyncMilvusClient(
                uri=url, token=token or "", timeout=REQUEST_TIMEOUT_SECONDS
            )

    @override
    async def _connect(self) -> None:
        await self._ensure_collection(
            CATALOG_NAME, _catalog_schema(), quantization=VectorQuantization.NONE
        )

    @override
    async def _ping(self) -> bool:
        return bool(await self._client.get_server_version(timeout=REQUEST_TIMEOUT_SECONDS))

    @override
    async def _server_version(self) -> str | None:
        version = await self._client.get_server_version(timeout=REQUEST_TIMEOUT_SECONDS)
        return str(version).removeprefix(VERSION_PREFIX)

    @override
    async def _close(self) -> None:
        await self._client.close()

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        dimensions = request.collection_dimensions
        if dimensions is None:
            return
        await self._ensure_collection(
            request.collection, _chunk_schema(dimensions), quantization=request.quantization
        )
        rows = [
            _chunk_row(chunk, vector)
            for chunk, vector in zip(request.chunks, request.vectors, strict=True)
        ]
        for batch in batched(rows, WRITE_BATCH_SIZE):
            await self._client.upsert(
                request.collection, list(batch), timeout=REQUEST_TIMEOUT_SECONDS
            )
        manifest = request.manifest
        if manifest is not None or await self._catalog_entry(request.collection) is None:
            await self._write_catalog_entry(request.collection, manifest)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        expression, parameters = (
            _filter_expression(request.concept_filter) if request.concept_filter else ("", {})
        )
        with _existing_collection(request.collection):
            (hits,) = await self._client.search(
                request.collection,
                data=[list(request.vector)],
                filter=expression,
                filter_params=parameters,
                limit=request.top_k,
                output_fields=[CHUNK_FIELD],
                search_params={"params": _search_parameters(request)},
                timeout=REQUEST_TIMEOUT_SECONDS,
                consistency_level=WRITE_VISIBLE,
            )
        return tuple(
            VectorMatch(chunk=_chunk_from_row(hit["entity"]), cosine_similarity=hit["distance"])
            for hit in hits
        )

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        if request.concept_paths is None:
            rows = self._rows(request.collection, [CHUNK_FIELD])
        else:
            rows = self._rows(
                request.collection,
                [CHUNK_FIELD],
                expression=f"{CONCEPT_PATH_FIELD} in {{{CONCEPT_PATH_FIELD}}}",
                parameters={CONCEPT_PATH_FIELD: list(request.concept_paths)},
            )
        return tuple([_chunk_from_row(row) async for row in rows])

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        rows = self._rows(collection, [CHUNK_FIELD, VECTOR_FIELD])
        return tuple([_stored_vector(row) async for row in rows])

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        rows = self._rows(
            request.collection,
            [CHUNK_FIELD, VECTOR_FIELD],
            expression=f"{ID_FIELD} in {{{ID_FIELD}}}",
            parameters={ID_FIELD: [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]},
        )
        return tuple([_stored_vector(row) async for row in rows])

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        with _existing_collection(request.collection):
            await self._client.delete(
                request.collection,
                ids=[stable_point_id(chunk_id) for chunk_id in request.chunk_ids],
                timeout=REQUEST_TIMEOUT_SECONDS,
            )

    @override
    async def _delete_collection(self, collection: str) -> None:
        await self._client.drop_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)
        await self._client.delete(
            CATALOG_NAME, ids=[stable_point_id(collection)], timeout=REQUEST_TIMEOUT_SECONDS
        )

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        manifest = await self._read_manifest(collection)
        with _existing_collection(collection):
            (counted,) = await self._client.query(
                collection,
                output_fields=[COUNT_FIELD],
                consistency_level=EVERY_WRITE,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
        return VectorCollection(
            name=collection, chunk_count=int(counted[COUNT_FIELD]), manifest=manifest
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_entry = await self._catalog_entry(collection)
        if catalog_entry is None:
            raise CollectionNotFoundError(collection=collection)
        return manifest_from_json(collection, catalog_entry[CATALOG_MANIFEST_FIELD])

    @override
    async def _list_collections(self) -> Sequence[str]:
        return [
            str(row[CATALOG_NAME_FIELD])
            async for row in self._rows(CATALOG_NAME, [CATALOG_NAME_FIELD])
        ]

    async def _ensure_collection(
        self, collection: str, schema: CollectionSchema, *, quantization: VectorQuantization
    ) -> None:
        index_params = self._client.prepare_index_params()
        index_params.add_index(
            VECTOR_FIELD,
            index_type=INDEX_TYPES[quantization],
            metric_type="COSINE",
            params=INDEX_PARAMETERS[quantization],
        )
        if not bool(await self._client.has_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)):
            await self._client.create_collection(
                collection,
                schema=schema,
                index_params=index_params,
                consistency_level=WRITE_VISIBLE,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            return
        # The client creates, indexes and loads in three calls, so a lost connection can leave a
        # collection that nothing can read.
        if not await self._client.list_indexes(collection, timeout=REQUEST_TIMEOUT_SECONDS):
            await self._client.create_index(
                collection, index_params, timeout=REQUEST_TIMEOUT_SECONDS
            )
        await self._client.load_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)

    async def _catalog_entry(self, collection: str) -> Mapping[str, object] | None:
        entries = await self._client.get(
            CATALOG_NAME,
            ids=[stable_point_id(collection)],
            output_fields=[CATALOG_MANIFEST_FIELD],
            consistency_level=WRITE_VISIBLE,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        return entries[0] if entries else None

    async def _write_catalog_entry(
        self, collection: str, manifest: CollectionManifest | None
    ) -> None:
        await self._client.upsert(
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

    async def _rows(
        self,
        collection: str,
        output_fields: list[str],
        *,
        expression: str = "",
        parameters: JsonObject | None = None,
    ) -> AsyncIterator[Mapping[str, Any]]:
        """Pages by primary key, because the async client has no iterator."""
        # The client logs a missing collection as an error, and every first ingestion reads one.
        if not bool(await self._client.has_collection(collection, timeout=REQUEST_TIMEOUT_SECONDS)):
            raise CollectionNotFoundError(collection=collection)
        with _existing_collection(collection):
            last_id = BEFORE_EVERY_ID
            while page := await self._client.query(
                collection,
                filter=" and ".join(filter(None, (expression, f"{ID_FIELD} > {{{LAST_ID}}}"))),
                filter_params={**(parameters or {}), LAST_ID: last_id},
                output_fields=[ID_FIELD, *output_fields],
                limit=READ_BATCH_SIZE,
                consistency_level=EVERY_WRITE,
                timeout=REQUEST_TIMEOUT_SECONDS,
                **PAGE_IN_KEY_ORDER,
            ):
                for row in page:
                    yield row
                last_id = page[-1][ID_FIELD]
