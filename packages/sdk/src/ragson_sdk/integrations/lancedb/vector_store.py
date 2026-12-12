# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
# pyright: reportUnknownParameterType=false, reportAttributeAccessIssue=false
from collections.abc import Mapping, Sequence
from contextlib import suppress
from datetime import timedelta
from pathlib import Path
from threading import Lock
from typing import ClassVar, override

import lancedb
import pyarrow
from lancedb.table import Table

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter, root_folder_of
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

ID_FIELD = "id"
VECTOR_FIELD = "vector"
CHUNK_FIELD = "chunk_json"
DISTANCE_FIELD = "_distance"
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
_catalog_lock = Lock()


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
        CONCEPT_PATH_FIELD: chunk.concept_path,
        CONCEPT_TYPE_FIELD: chunk.concept.concept_type,
        STATUS_FIELD: chunk.concept.status,
        TRUST_TIER_FIELD: chunk.concept.trust_tier,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        TAGS_FIELD: list(chunk.concept.tags),
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(chunk.concept),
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
        _is_any_of(field_name, allowed_values)
        for field_name, allowed_values in (
            (CONCEPT_TYPE_FIELD, concept_filter.concept_types),
            (STATUS_FIELD, concept_filter.statuses),
            (TRUST_TIER_FIELD, concept_filter.trust_tiers),
            (ROOT_FOLDER_FIELD, concept_filter.root_folders),
        )
        if allowed_values
    ]
    if concept_filter.tags:
        conditions.append(f"array_has_any({TAGS_FIELD}, [{_sql_texts(concept_filter.tags)}])")
    if concept_filter.exclude_stale:
        conditions.append(f"{STALE_AFTER_TIMESTAMP_FIELD} > {current_timestamp()}")
    return " AND ".join(conditions)


def _replace_rows(table: Table, key_field: str, rows: list[JsonObject]) -> None:
    (
        table.merge_insert(key_field)
        .when_matched_update_all()
        .when_not_matched_insert_all()
        .execute(rows)
    )


class LanceDbVectorStore(VectorStore):
    """One table per collection and no vector index, so every search is exact.

    Add an index when one collection passes about 100,000 chunks.
    """

    name: ClassVar[VectorStoreName] = VectorStoreName.LANCEDB
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (OSError, RuntimeError, ValueError)

    def __init__(self, *, directory: Path, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        with self._vendor_errors_wrapped("connect", VectorStoreOperationError):
            directory.mkdir(parents=True, exist_ok=True)
            self._connection = lancedb.connect(directory)
            self._connection.create_table(CATALOG_NAME, schema=CATALOG_SCHEMA, exist_ok=True)

    @override
    def _ping(self) -> bool:
        self._connection.open_table(CATALOG_NAME)
        return True

    @override
    def _server_version(self) -> str | None:
        return lancedb.__version__

    @override
    def _close(self) -> None:
        return None

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        dimensions = _collection_dimensions(request)
        if dimensions is None:
            return
        table = self._connection.create_table(
            request.collection, schema=_chunk_schema(dimensions), exist_ok=True
        )
        if request.chunks:
            _replace_rows(
                table,
                ID_FIELD,
                [
                    _chunk_row(chunk, vector)
                    for chunk, vector in zip(request.chunks, request.vectors, strict=True)
                ],
            )
        ends_the_ingestion = request.manifest is not None
        if ends_the_ingestion:
            # Every write page leaves its own small file, and a search reads them all.
            table.optimize(cleanup_older_than=OLD_VERSION_LIFETIME)
        if ends_the_ingestion or not self._catalog_rows(request.collection):
            self._write_catalog_row(request.collection, request.manifest)

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        search = (
            self._table(request.collection)
            .search(list(request.vector), vector_column_name=VECTOR_FIELD)
            .distance_type("cosine")
            .select([CHUNK_FIELD, DISTANCE_FIELD])
            .limit(request.top_k)
        )
        if request.concept_filter is not None:
            search = search.where(_filter_sql(request.concept_filter), prefilter=True)
        return tuple(
            VectorMatch(chunk=_chunk_from_row(row), cosine_similarity=1.0 - row[DISTANCE_FIELD])
            for row in search.to_list()
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        scan = self._table(request.collection).search().select([CHUNK_FIELD])
        if request.concept_paths is not None:
            scan = scan.where(_is_any_of(CONCEPT_PATH_FIELD, request.concept_paths))
        return tuple(_chunk_from_row(row) for row in scan.to_list())

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        scan = self._table(collection).search().select([CHUNK_FIELD, VECTOR_FIELD])
        return tuple(
            StoredVector(chunk=_chunk_from_row(row), vector=tuple(row[VECTOR_FIELD]))
            for row in scan.to_list()
        )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        point_ids = [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
        self._table(request.collection).delete(_is_any_of(ID_FIELD, point_ids))

    @override
    def _delete_collection(self, collection: str) -> None:
        with suppress(CollectionNotFoundError):
            self._table(collection)
            self._connection.drop_table(collection)
        with _catalog_lock:
            self._connection.open_table(CATALOG_NAME).delete(
                _is_any_of(CATALOG_NAME_FIELD, [collection])
            )

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        return VectorCollection(
            name=collection,
            chunk_count=self._table(collection).count_rows(),
            manifest=self._read_manifest(collection),
        )

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        catalog_rows = self._catalog_rows(collection)
        if not catalog_rows:
            raise CollectionNotFoundError(collection=collection)
        return manifest_from_json(collection, catalog_rows[0][CATALOG_MANIFEST_FIELD])

    @override
    def _list_collections(self) -> Sequence[str]:
        scan = self._connection.open_table(CATALOG_NAME).search().select([CATALOG_NAME_FIELD])
        return [str(row[CATALOG_NAME_FIELD]) for row in scan.to_list()]

    def _table(self, collection: str) -> Table:
        try:
            return self._connection.open_table(collection)
        except ValueError as error:
            raise CollectionNotFoundError(collection=collection) from error

    def _catalog_rows(self, collection: str) -> list[dict[str, object]]:
        return (
            self._connection.open_table(CATALOG_NAME)
            .search()
            .where(_is_any_of(CATALOG_NAME_FIELD, [collection]))
            .to_list()
        )

    def _write_catalog_row(self, collection: str, manifest: CollectionManifest | None) -> None:
        with _catalog_lock:
            catalog = self._connection.open_table(CATALOG_NAME)
            _replace_rows(
                catalog,
                CATALOG_NAME_FIELD,
                [
                    {
                        CATALOG_NAME_FIELD: collection,
                        CATALOG_MANIFEST_FIELD: manifest.model_dump_json() if manifest else None,
                    }
                ],
            )
            catalog.optimize(cleanup_older_than=OLD_VERSION_LIFETIME)


def _collection_dimensions(request: VectorUpsertRequest) -> int | None:
    if request.vectors:
        return len(request.vectors[0])
    return request.manifest.embedding_dimensions if request.manifest else None
