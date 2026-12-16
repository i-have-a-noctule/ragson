# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
# pyright: reportUnknownParameterType=false, reportAttributeAccessIssue=false
import asyncio
from collections.abc import Mapping, Sequence
from contextlib import suppress
from datetime import timedelta
from pathlib import Path
from typing import ClassVar, override

import lancedb
import pyarrow
from lancedb import AsyncConnection, AsyncTable
from lancedb.index import HnswSq, IvfRq

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.blocking import BlockingPool, run_blocking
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

ID_FIELD = "id"
VECTOR_FIELD = "vector"
CHUNK_FIELD = "chunk_json"
DISTANCE_FIELD = "_distance"
COSINE = "cosine"
QUANTIZED_INDEXES: dict[VectorQuantization, HnswSq | IvfRq] = {
    VectorQuantization.INT8: HnswSq(distance_type=COSINE),
    VectorQuantization.BINARY: IvfRq(distance_type=COSINE, num_bits=1),
}
# Every write leaves an old version that slows down the next compaction. A read in progress still
# needs the version it opened, so a version stays longer than any read takes.
OLD_VERSION_LIFETIME = timedelta(minutes=10)
TEXT_FIELDS = (
    ID_FIELD,
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    STATUS_FIELD,
    TRUST_TIER_FIELD,
    ROOT_FOLDER_FIELD,
    CHUNK_FIELD,
)
CATALOG_SCHEMA = pyarrow.schema(
    [
        pyarrow.field(CATALOG_NAME_FIELD, pyarrow.string()),
        pyarrow.field(CATALOG_MANIFEST_FIELD, pyarrow.string()),
    ]
)

# Every knowledge base writes to the one catalog of its folder, and LanceDB rejects a compaction
# that meets another write. One lock for all folders is enough: a catalog write is one small row.
_catalog_lock = asyncio.Lock()


def _chunk_schema(dimensions: int) -> pyarrow.Schema:
    return pyarrow.schema(
        [
            *(pyarrow.field(field_name, pyarrow.string()) for field_name in TEXT_FIELDS),
            pyarrow.field(VECTOR_FIELD, pyarrow.list_(pyarrow.float32(), dimensions)),
            pyarrow.field(TAGS_FIELD, pyarrow.list_(pyarrow.string())),
            # A 32-bit float cannot hold the timestamp of a concept that never goes stale.
            pyarrow.field(STALE_AFTER_TIMESTAMP_FIELD, pyarrow.float64()),
        ]
    )


def _chunk_row(chunk: Chunk, vector: Sequence[float]) -> JsonObject:
    return {
        ID_FIELD: stable_point_id(chunk.chunk_id),
        VECTOR_FIELD: list(vector),
        **filterable_fields_of(chunk),
        CHUNK_FIELD: chunk.model_dump_json(),
    }


def _chunk_from_row(row: Mapping[str, object]) -> Chunk:
    return Chunk.model_validate_json(str(row[CHUNK_FIELD]))


def _sql_texts(values: Sequence[str]) -> str:
    return ", ".join(_sql_text(value) for value in values)


def _sql_text(value: str) -> str:
    escaped_value = value.replace("'", "''")
    return f"'{escaped_value}'"


def _is_any_of(field_name: str, values: Sequence[str]) -> str:
    return f"{field_name} IN ({_sql_texts(values)})"


def _filter_sql(concept_filter: ConceptFilter) -> str:
    conditions = [
        f"array_has_any({field_name}, [{_sql_texts(allowed_values)}])"
        if field_name == TAGS_FIELD
        else _is_any_of(field_name, allowed_values)
        for field_name, allowed_values in allowed_values_by_field(concept_filter).items()
    ]
    if concept_filter.exclude_stale:
        conditions.append(f"{STALE_AFTER_TIMESTAMP_FIELD} > {current_timestamp()}")
    return " AND ".join(conditions)


async def _replace_rows(table: AsyncTable, key_field: str, rows: list[JsonObject]) -> None:
    await (
        table.merge_insert(key_field)
        .when_matched_update_all()
        .when_not_matched_insert_all()
        .execute(rows)
    )


async def _ensure_quantized_index(table: AsyncTable, quantization: VectorQuantization) -> None:
    """Runs at the end of an ingestion, because the index learns its ranges from the rows."""
    if quantization is VectorQuantization.NONE or await table.count_rows() == 0:
        return
    has_index = any(VECTOR_FIELD in index.columns for index in await table.list_indices())
    if not has_index:
        await table.create_index(VECTOR_FIELD, config=QUANTIZED_INDEXES[quantization])


class LanceDbVectorStore(VectorStore):
    """One table per collection. A float32 table has no vector index, so its search is exact.

    Add a float32 index when one collection passes about 100,000 chunks.
    """

    name: ClassVar[VectorStoreName] = VectorStoreName.LANCEDB
    quantization_support = QUANTIZATION_SUPPORT[VectorStoreName.LANCEDB]
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (OSError, RuntimeError, ValueError)

    def __init__(self, *, directory: Path, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._directory = directory
        self._connection: AsyncConnection | None = None

    @override
    async def _connect(self) -> None:
        await run_blocking(
            BlockingPool.FILES_AND_CPU, self._directory.mkdir, parents=True, exist_ok=True
        )
        self._connection = await lancedb.connect_async(self._directory)
        await self._connection.create_table(CATALOG_NAME, schema=CATALOG_SCHEMA, exist_ok=True)

    @override
    async def _ping(self) -> bool:
        await self._catalog()
        return True

    @override
    async def _server_version(self) -> str | None:
        return lancedb.__version__

    @override
    async def _close(self) -> None:
        if self._connection is not None:
            self._connection.close()

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        dimensions = request.collection_dimensions
        if dimensions is None:
            return
        table = await self._opened_connection.create_table(
            request.collection, schema=_chunk_schema(dimensions), exist_ok=True
        )
        if request.chunks:
            await _replace_rows(
                table,
                ID_FIELD,
                [
                    _chunk_row(chunk, vector)
                    for chunk, vector in zip(request.chunks, request.vectors, strict=True)
                ],
            )
        ends_the_ingestion = request.manifest is not None
        if ends_the_ingestion:
            await _ensure_quantized_index(table, request.quantization)
            # Every write page leaves its own small file, and a search reads them all.
            await table.optimize(cleanup_older_than=OLD_VERSION_LIFETIME)
        if ends_the_ingestion or not await self._catalog_rows(request.collection):
            await self._write_catalog_row(request.collection, request.manifest)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        table = await self._table(request.collection)
        search = (
            table.vector_search(list(request.vector))
            .column(VECTOR_FIELD)
            .distance_type(COSINE)
            .select([CHUNK_FIELD, DISTANCE_FIELD])
            .limit(request.top_k)
        )
        if request.quantization is not VectorQuantization.NONE and request.rescore:
            search = search.refine_factor(RESCORE_OVERSAMPLING)
        if request.concept_filter is not None:
            search = search.where(_filter_sql(request.concept_filter))
        return tuple(
            VectorMatch(chunk=_chunk_from_row(row), cosine_similarity=1.0 - row[DISTANCE_FIELD])
            for row in await search.to_list()
        )

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        table = await self._table(request.collection)
        scan = table.query().select([CHUNK_FIELD])
        if request.concept_paths is not None:
            scan = scan.where(_is_any_of(CONCEPT_PATH_FIELD, request.concept_paths))
        return tuple(_chunk_from_row(row) for row in await scan.to_list())

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        table = await self._table(collection)
        scan = table.query().select([CHUNK_FIELD, VECTOR_FIELD])
        return tuple(
            StoredVector(chunk=_chunk_from_row(row), vector=tuple(row[VECTOR_FIELD]))
            for row in await scan.to_list()
        )

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        point_ids = [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
        table = await self._table(request.collection)
        scan = (
            table.query().select([CHUNK_FIELD, VECTOR_FIELD]).where(_is_any_of(ID_FIELD, point_ids))
        )
        return tuple(
            StoredVector(chunk=_chunk_from_row(row), vector=tuple(row[VECTOR_FIELD]))
            for row in await scan.to_list()
        )

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        point_ids = [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
        table = await self._table(request.collection)
        await table.delete(_is_any_of(ID_FIELD, point_ids))

    @override
    async def _delete_collection(self, collection: str) -> None:
        with suppress(CollectionNotFoundError):
            await self._table(collection)
            await self._opened_connection.drop_table(collection)
        async with _catalog_lock:
            catalog = await self._catalog()
            await catalog.delete(_is_any_of(CATALOG_NAME_FIELD, [collection]))

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        table = await self._table(collection)
        return VectorCollection(
            name=collection,
            chunk_count=await table.count_rows(),
            manifest=await self._read_manifest(collection),
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_rows = await self._catalog_rows(collection)
        if not catalog_rows:
            raise CollectionNotFoundError(collection=collection)
        return manifest_from_json(collection, catalog_rows[0][CATALOG_MANIFEST_FIELD])

    @override
    async def _list_collections(self) -> Sequence[str]:
        catalog = await self._catalog()
        scan = catalog.query().select([CATALOG_NAME_FIELD])
        return [str(row[CATALOG_NAME_FIELD]) for row in await scan.to_list()]

    @property
    def _opened_connection(self) -> AsyncConnection:
        if self._connection is None:
            raise RuntimeError("connect() was not awaited")
        return self._connection

    async def _table(self, collection: str) -> AsyncTable:
        try:
            return await self._opened_connection.open_table(collection)
        except ValueError as error:
            raise CollectionNotFoundError(collection=collection) from error

    async def _catalog(self) -> AsyncTable:
        return await self._opened_connection.open_table(CATALOG_NAME)

    async def _catalog_rows(self, collection: str) -> list[dict[str, object]]:
        catalog = await self._catalog()
        scan = catalog.query().where(_is_any_of(CATALOG_NAME_FIELD, [collection]))
        return await scan.to_list()

    async def _write_catalog_row(
        self, collection: str, manifest: CollectionManifest | None
    ) -> None:
        async with _catalog_lock:
            catalog = await self._catalog()
            await _replace_rows(
                catalog,
                CATALOG_NAME_FIELD,
                [
                    {
                        CATALOG_NAME_FIELD: collection,
                        CATALOG_MANIFEST_FIELD: manifest.model_dump_json() if manifest else None,
                    }
                ],
            )
            await catalog.optimize(cleanup_older_than=OLD_VERSION_LIFETIME)
