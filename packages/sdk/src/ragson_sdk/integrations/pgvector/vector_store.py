from collections.abc import Sequence
from typing import NotRequired, TypedDict, override

from pgvector.sqlalchemy import BIT, Vector
from pydantic import TypeAdapter
from sqlalchemy import (
    BindParameter,
    Column,
    ColumnElement,
    Integer,
    MetaData,
    RowMapping,
    Table,
    Text,
    cast,
    delete,
    exists,
    func,
    literal,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, array
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.sql.selectable import Exists, Select

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.integrations.pgvector.database_url import psycopg_url
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import manifest_from_json
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
from ragson_sdk.vector_stores.naming import short_digest
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT, RESCORE_OVERSAMPLING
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

UPSERT_BATCH_SIZE = 500
CREATE_VECTOR_EXTENSION = text("CREATE EXTENSION IF NOT EXISTS vector")
REACHABILITY_QUERY = text("SELECT 1")
VERSION_PART_SEPARATOR = "."
MANIFEST_METADATA_KEY = "rag_manifest"
BINARY_INDEX_PREFIX = "rag_vector_chunks_binary_"
BINARY_INDEX_DIGEST_LENGTH = 16
MINIMUM_SEARCH_WIDTH = 128
# pgvector refuses a wider search.
MAXIMUM_SEARCH_WIDTH = 1000
UPDATABLE_CHUNK_COLUMNS = ("text", "concept_path", "metadata", "embedding")

METADATA = MetaData()

VECTOR_COLLECTIONS = Table(
    "rag_vector_collections",
    METADATA,
    Column("name", Text, primary_key=True),
    Column("metadata", JSONB, nullable=False, server_default="{}"),
    Column("dimensions", Integer),
)

VECTOR_CHUNKS = Table(
    "rag_vector_chunks",
    METADATA,
    Column("collection", Text, primary_key=True),
    Column("chunk_id", Text, primary_key=True),
    Column("text", Text, nullable=False),
    Column("concept_path", Text, nullable=False, index=True),
    Column("metadata", JSONB, nullable=False),
    Column("embedding", Vector(), nullable=False),
)
CHUNK_RECORD_COLUMNS = (VECTOR_CHUNKS.c.chunk_id, VECTOR_CHUNKS.c.text, VECTOR_CHUNKS.c.metadata)


class ChunkRow(TypedDict):
    collection: str
    chunk_id: str
    text: str
    concept_path: str
    metadata: JsonObject
    embedding: list[float]


class CollectionRow(TypedDict):
    name: str
    metadata: NotRequired[dict[str, str]]
    dimensions: NotRequired[int]


stored_metadata_adapter = TypeAdapter(JsonObject)


def _chunk_rows(request: VectorUpsertRequest) -> list[ChunkRow]:
    return [
        _chunk_row(request.collection, chunk, vector)
        for chunk, vector in zip(request.chunks, request.vectors, strict=True)
    ]


def _chunks_from_rows(rows: Sequence[RowMapping]) -> tuple[Chunk, ...]:
    return tuple(_chunk_from_row(row) for row in rows)


def _stored_vectors_from_rows(rows: Sequence[RowMapping]) -> tuple[StoredVector, ...]:
    return tuple(
        StoredVector(
            chunk=_chunk_from_row(row),
            vector=tuple(float(component) for component in row["embedding"]),
        )
        for row in rows
    )


def _chunk_from_row(row: RowMapping) -> Chunk:
    stored_fields = stored_metadata_adapter.validate_python(row["metadata"])
    record_fields: dict[str, RecordFieldValue] = {
        field_name: field_value
        for field_name, field_value in stored_fields.items()
        if isinstance(field_value, str | int | float | bool)
    }
    return chunk_from_record(
        StoredChunkRecord(
            chunk_id=str(row["chunk_id"]), text=str(row["text"]), fields=record_fields
        )
    )


def _chunk_row(collection: str, chunk: Chunk, vector: Sequence[float]) -> ChunkRow:
    record = chunk_to_record(chunk)
    return {
        "collection": collection,
        "chunk_id": record.chunk_id,
        "text": record.text,
        "concept_path": chunk.concept_path,
        "metadata": {**record.fields, TAGS_FIELD: list(chunk.concept.tags)},
        "embedding": list(vector),
    }


def _concept_conditions(concept_filter: ConceptFilter) -> list[ColumnElement[bool]]:
    stored_fields = VECTOR_CHUNKS.c.metadata
    conditions = [
        stored_fields[field_name].astext.in_(allowed_values)
        for field_name, allowed_values in (
            (CONCEPT_TYPE_FIELD, concept_filter.concept_types),
            (STATUS_FIELD, concept_filter.statuses),
            (TRUST_TIER_FIELD, concept_filter.trust_tiers),
            (ROOT_FOLDER_FIELD, concept_filter.root_folders),
        )
        if allowed_values
    ]
    if concept_filter.tags:
        conditions.append(stored_fields[TAGS_FIELD].has_any(array(concept_filter.tags)))
    if concept_filter.exclude_stale:
        conditions.append(
            stored_fields[STALE_AFTER_TIMESTAMP_FIELD].as_float() > current_timestamp()
        )
    return conditions


class PgvectorVectorStore(VectorStore):
    name = VectorStoreName.PGVECTOR
    quantization_support = QUANTIZATION_SUPPORT[name]
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, database_url: str, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        try:
            self._engine: AsyncEngine = create_async_engine(
                psycopg_url(database_url), pool_pre_ping=True
            )
        except (SQLAlchemyError, ValueError) as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    async def _connect(self) -> None:
        async with self._engine.begin() as connection:
            await connection.execute(CREATE_VECTOR_EXTENSION)
        async with self._engine.begin() as connection:
            await connection.run_sync(METADATA.create_all)

    @override
    async def _ping(self) -> bool:
        async with self._engine.connect() as connection:
            await connection.execute(REACHABILITY_QUERY)
        return True

    @override
    async def _server_version(self) -> str | None:
        async with self._engine.connect() as connection:
            version_parts = connection.dialect.server_version_info or ()
        return VERSION_PART_SEPARATOR.join(str(part) for part in version_parts) or None

    @override
    async def _close(self) -> None:
        await self._engine.dispose()

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        collection_row: CollectionRow = {"name": request.collection}
        if request.manifest is not None:
            collection_row["metadata"] = {MANIFEST_METADATA_KEY: request.manifest.model_dump_json()}
        if request.chunks:
            collection_row["dimensions"] = len(request.vectors[0])
        chunk_rows = await run_blocking(BlockingPool.FILES_AND_CPU, _chunk_rows, request)
        async with self._engine.begin() as connection:
            await _upsert_collection_row(connection, collection_row)
            if chunk_rows and request.quantization is VectorQuantization.BINARY:
                await _ensure_binary_index(
                    connection, request.collection, dimensions=len(request.vectors[0])
                )
            for batch_start in range(0, len(chunk_rows), UPSERT_BATCH_SIZE):
                await _upsert_chunk_rows(
                    connection, chunk_rows[batch_start : batch_start + UPSERT_BATCH_SIZE]
                )

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        distance = VECTOR_CHUNKS.c.embedding.cosine_distance(list(request.vector)).label("distance")
        concept_conditions = (
            _concept_conditions(request.concept_filter) if request.concept_filter else []
        )
        is_binary = request.quantization is VectorQuantization.BINARY
        conditions = (
            [VECTOR_CHUNKS.c.chunk_id.in_(_binary_candidates(request, concept_conditions))]
            if is_binary
            else concept_conditions
        )
        statement = (
            select(*CHUNK_RECORD_COLUMNS, distance)
            .where(VECTOR_CHUNKS.c.collection == request.collection, *conditions)
            .order_by(distance)
            .limit(request.top_k)
        )
        async with self._engine.connect() as connection:
            await self._ensure_collection_exists(connection, request.collection)
            if is_binary:
                await _prepare_binary_search(connection, request)
            rows = (await connection.execute(statement)).mappings().all()
        return tuple(
            VectorMatch(chunk=_chunk_from_row(row), cosine_similarity=1.0 - float(row["distance"]))
            for row in rows
        )

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        statement = select(*CHUNK_RECORD_COLUMNS).where(
            VECTOR_CHUNKS.c.collection == request.collection
        )
        if request.concept_paths is not None:
            statement = statement.where(VECTOR_CHUNKS.c.concept_path.in_(request.concept_paths))
        async with self._engine.connect() as connection:
            await self._ensure_collection_exists(connection, request.collection)
            rows = (await connection.execute(statement)).mappings().all()
        return await run_blocking(BlockingPool.FILES_AND_CPU, _chunks_from_rows, rows)

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return await self._vectors_where(collection)

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        return await self._vectors_where(
            request.collection, VECTOR_CHUNKS.c.chunk_id.in_(request.chunk_ids)
        )

    async def _vectors_where(
        self, collection: str, *conditions: ColumnElement[bool]
    ) -> tuple[StoredVector, ...]:
        statement = select(*CHUNK_RECORD_COLUMNS, VECTOR_CHUNKS.c.embedding).where(
            VECTOR_CHUNKS.c.collection == collection, *conditions
        )
        async with self._engine.connect() as connection:
            await self._ensure_collection_exists(connection, collection)
            rows = (await connection.execute(statement)).mappings().all()
        return await run_blocking(BlockingPool.FILES_AND_CPU, _stored_vectors_from_rows, rows)

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        async with self._engine.begin() as connection:
            await self._ensure_collection_exists(connection, request.collection)
            await connection.execute(
                delete(VECTOR_CHUNKS).where(
                    VECTOR_CHUNKS.c.collection == request.collection,
                    VECTOR_CHUNKS.c.chunk_id.in_(request.chunk_ids),
                )
            )

    @override
    async def _delete_collection(self, collection: str) -> None:
        async with self._engine.begin() as connection:
            await connection.execute(text(f"DROP INDEX IF EXISTS {_binary_index_name(collection)}"))
            await connection.execute(
                delete(VECTOR_CHUNKS).where(VECTOR_CHUNKS.c.collection == collection)
            )
            await connection.execute(
                delete(VECTOR_COLLECTIONS).where(VECTOR_COLLECTIONS.c.name == collection)
            )

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        chunk_count = (
            select(func.count())
            .select_from(VECTOR_CHUNKS)
            .where(VECTOR_CHUNKS.c.collection == collection)
            .scalar_subquery()
        )
        statement = select(VECTOR_COLLECTIONS.c.metadata, chunk_count.label("count")).where(
            VECTOR_COLLECTIONS.c.name == collection
        )
        async with self._engine.connect() as connection:
            row = (await connection.execute(statement)).mappings().first()
        if row is None:
            return None
        collection_metadata: JsonObject = dict(row["metadata"] or {})
        return VectorCollection(
            name=collection,
            chunk_count=int(row["count"]),
            manifest=manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY)),
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        statement = select(VECTOR_COLLECTIONS.c.metadata).where(
            VECTOR_COLLECTIONS.c.name == collection
        )
        async with self._engine.connect() as connection:
            row = (await connection.execute(statement)).mappings().first()
        if row is None:
            return None
        collection_metadata: JsonObject = dict(row["metadata"] or {})
        return manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY))

    @override
    async def _list_collections(self) -> Sequence[str]:
        async with self._engine.connect() as connection:
            names = await connection.scalars(select(VECTOR_COLLECTIONS.c.name))
            return names.all()

    async def _ensure_collection_exists(self, connection: AsyncConnection, collection: str) -> None:
        collection_exists = await connection.scalar(select(_collection_exists(collection)))
        if not collection_exists:
            raise CollectionNotFoundError(collection=collection)


def _binary_index_name(collection: str) -> str:
    return f"{BINARY_INDEX_PREFIX}{short_digest(collection, BINARY_INDEX_DIGEST_LENGTH)}"


# CREATE INDEX takes no parameters, so the collection name goes in as an escaped literal.
async def _ensure_binary_index(
    connection: AsyncConnection, collection: str, *, dimensions: int
) -> None:
    index_name = _binary_index_name(collection)
    # `IF NOT EXISTS` alone locks the table, which stops the writes of every other collection.
    if await connection.scalar(select(func.to_regclass(index_name))) is not None:
        return
    collection_literal = collection.replace("'", "''")
    await connection.exec_driver_sql(
        f"CREATE INDEX IF NOT EXISTS {index_name} ON {VECTOR_CHUNKS.name} "
        f"USING hnsw ((binary_quantize(embedding)::bit({dimensions})) bit_hamming_ops) "
        f"WHERE collection = '{collection_literal}'"
    )


def _binary_candidates(
    request: VectorQueryRequest, concept_conditions: Sequence[ColumnElement[bool]]
) -> Select[tuple[str]]:
    """The nearest chunk ids by the sign of each number; the outer query orders them by cosine."""
    dimensions = len(request.vector)
    stored_bits = cast(func.binary_quantize(VECTOR_CHUNKS.c.embedding), BIT(dimensions))
    query_bits = cast(
        func.binary_quantize(cast(list(request.vector), Vector(dimensions))), BIT(dimensions)
    )
    # A partial index is chosen only when the plan sees the collection name itself.
    collection_name: BindParameter[str] = literal(request.collection, Text(), literal_execute=True)
    return (
        select(VECTOR_CHUNKS.c.chunk_id)
        .where(VECTOR_CHUNKS.c.collection == collection_name, *concept_conditions)
        .order_by(stored_bits.op("<~>")(query_bits))
        .limit(request.top_k * RESCORE_OVERSAMPLING)
    )


async def _prepare_binary_search(connection: AsyncConnection, request: VectorQueryRequest) -> None:
    if request.concept_filter is not None:
        # The index applies a filter after its search and can return too few chunks.
        await connection.execute(text("SET LOCAL enable_indexscan = off"))
        return
    candidate_count = request.top_k * RESCORE_OVERSAMPLING
    search_width = min(max(MINIMUM_SEARCH_WIDTH, candidate_count), MAXIMUM_SEARCH_WIDTH)
    await connection.execute(text(f"SET LOCAL hnsw.ef_search = {search_width}"))


def _collection_exists(collection: str) -> Exists:
    return exists().where(VECTOR_COLLECTIONS.c.name == collection)


async def _upsert_collection_row(
    connection: AsyncConnection, collection_row: CollectionRow
) -> None:
    collection_insert = postgresql_insert(VECTOR_COLLECTIONS).values(collection_row)
    updated_columns = {
        column_name: collection_insert.excluded[column_name]
        for column_name in collection_row
        if column_name != "name"
    }
    await connection.execute(
        collection_insert.on_conflict_do_update(index_elements=["name"], set_=updated_columns)
        if updated_columns
        else collection_insert.on_conflict_do_nothing(index_elements=["name"])
    )


async def _upsert_chunk_rows(connection: AsyncConnection, chunk_rows: list[ChunkRow]) -> None:
    chunk_insert = postgresql_insert(VECTOR_CHUNKS)
    await connection.execute(
        chunk_insert.on_conflict_do_update(
            index_elements=["collection", "chunk_id"],
            set_={
                column_name: chunk_insert.excluded[column_name]
                for column_name in UPDATABLE_CHUNK_COLUMNS
            },
        ),
        chunk_rows,
    )
