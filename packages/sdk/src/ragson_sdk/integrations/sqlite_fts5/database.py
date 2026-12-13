import json
import sqlite3
import threading
from collections.abc import Generator, Sequence
from contextlib import contextmanager, suppress
from pathlib import Path

from ragson_sdk.chunks.schemas import Chunk, root_folder_of
from ragson_sdk.integrations.sqlite_fts5.schema import (
    ADD_ROOT_FOLDER_COLUMN,
    BACKFILL_ROOT_FOLDER,
    CREATE_COLLECTIONS_TABLE,
    CREATE_RECORDS_TABLE,
    MINIMUM_SQLITE_VERSION,
    RECORD_COLUMN_NAMES,
    ROOT_FOLDER_COLUMN,
    UPSERT_RECORD,
    batches_of_bound_values,
    concept_filter_sql,
    create_fts_table,
    delete_fts_row,
    fts_table_for,
    indexed_columns,
    insert_fts_row,
    match_expression,
    placeholders,
    search_query,
)
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.errors import (
    LexicalCollectionNotFoundError,
    LexicalStoreOperationError,
)
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalCollectionManifest,
    LexicalDeletionRequest,
    LexicalMatch,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.vector_stores.records import current_timestamp, stale_after_timestamp

StoredRow = tuple[int, str]
STORE_NAME = "SqliteFts5LexicalStore"
MINIMUM_SQLITE_VERSION_TEXT = ".".join(str(part) for part in MINIMUM_SQLITE_VERSION)


class SqliteFts5Database:
    """All SQL of the FTS5 store. It blocks, so the store runs each call in a pool thread.

    Writes share one connection behind a lock. Each pool thread reads through its own read-only
    connection, so searches run side by side and WAL keeps them clear of the writer.
    """

    _connection: sqlite3.Connection

    def __init__(self, *, database_path: Path) -> None:
        self._database_path = database_path
        self._lock = threading.Lock()
        self._readers_lock = threading.Lock()
        self._readers_by_thread: dict[int, sqlite3.Connection] = {}
        self._is_open = False

    def open(self) -> None:
        _require_full_text_search()
        self._database_path.parent.mkdir(parents=True, exist_ok=True)
        self._connection = sqlite3.connect(
            self._database_path, check_same_thread=False, isolation_level=None
        )
        self._is_open = True
        self._connection.execute("PRAGMA journal_mode=WAL")
        self._connection.execute(CREATE_COLLECTIONS_TABLE)
        self._connection.execute(CREATE_RECORDS_TABLE)
        self._add_root_folder_column()

    def _add_root_folder_column(self) -> None:
        record_columns = {
            column_name for (column_name,) in self._connection.execute(RECORD_COLUMN_NAMES)
        }
        if ROOT_FOLDER_COLUMN in record_columns:
            return
        with self._connection:
            self._connection.execute(ADD_ROOT_FOLDER_COLUMN)
            self._connection.execute(BACKFILL_ROOT_FOLDER)

    def ping(self) -> bool:
        return self._reader().execute("SELECT 1").fetchone() == (1,)

    def close(self) -> None:
        with self._lock, self._readers_lock:
            for reader in self._readers_by_thread.values():
                reader.close()
            self._readers_by_thread.clear()
            if self._is_open:
                self._connection.close()
                self._is_open = False

    # A thread id is reused only after its thread ended, so one reader never serves two at once.
    def _reader(self) -> sqlite3.Connection:
        thread_id = threading.get_ident()
        with self._readers_lock:
            reader = self._readers_by_thread.get(thread_id)
            if reader is None:
                reader = sqlite3.connect(
                    f"{self._database_path.resolve().as_uri()}?mode=ro",
                    uri=True,
                    check_same_thread=False,
                    isolation_level=None,
                )
                self._readers_by_thread[thread_id] = reader
            return reader

    def upsert(self, request: LexicalUpsertRequest) -> None:
        with self._transaction():
            table_name = self._table_created_for(request.collection, request.language)
            if request.chunks:
                self._replace_chunks(request.collection, table_name, request.chunks)
            if request.manifest is not None:
                self._connection.execute(
                    "UPDATE lexical_collections SET manifest_json = ? WHERE name = ?",
                    (request.manifest.model_dump_json(), request.collection),
                )

    def search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        expression = match_expression(request.query)
        if expression is None:
            return ()
        filter_sql, filter_values = concept_filter_sql(
            request.concept_filter, now=current_timestamp()
        )
        column_weights = request.column_weights
        reader = self._reader()
        table_name = _table_of(reader, request.collection)
        rows: list[tuple[str, float]] = reader.execute(
            search_query(table_name, filter_sql),
            (
                column_weights.text,
                column_weights.heading,
                column_weights.title,
                expression,
                request.collection,
                *filter_values,
                request.top_k,
            ),
        ).fetchall()
        return [
            LexicalMatch(chunk=Chunk.model_validate_json(chunk_json), relevance=relevance)
            for chunk_json, relevance in rows
        ]

    def chunks(self, collection: str) -> tuple[Chunk, ...]:
        reader = self._reader()
        _table_of(reader, collection)
        rows: list[tuple[str]] = reader.execute(
            "SELECT chunk_json FROM lexical_records WHERE collection = ? ORDER BY row_id",
            (collection,),
        ).fetchall()
        return tuple(Chunk.model_validate_json(chunk_json) for (chunk_json,) in rows)

    def delete_chunks(self, request: LexicalDeletionRequest) -> None:
        with self._transaction():
            table_name = self._table_of(request.collection)
            stored_rows = self._stored_rows(request.collection, request.chunk_ids)
            self._remove_from_index(table_name, stored_rows)
            self._connection.executemany(
                "DELETE FROM lexical_records WHERE row_id = ?",
                [(row_id,) for row_id, _ in stored_rows],
            )

    def clear_manifest(self, collection: str) -> None:
        with self._transaction():
            self._table_of(collection)
            self._connection.execute(
                "UPDATE lexical_collections SET manifest_json = NULL WHERE name = ?",
                (collection,),
            )

    def delete_collection(self, collection: str) -> None:
        with self._transaction():
            table_name = self._table_of(collection)
            self._connection.execute(f"DROP TABLE IF EXISTS {table_name}")
            self._connection.execute(
                "DELETE FROM lexical_records WHERE collection = ?", (collection,)
            )
            self._connection.execute(
                "DELETE FROM lexical_collections WHERE name = ?", (collection,)
            )

    def describe_collection(self, collection: str) -> LexicalCollection:
        reader = self._reader()
        described: tuple[str, str | None] | None = reader.execute(
            "SELECT language, manifest_json FROM lexical_collections WHERE name = ?",
            (collection,),
        ).fetchone()
        if described is None:
            raise LexicalCollectionNotFoundError(collection=collection)
        (chunk_count,) = reader.execute(
            "SELECT COUNT(*) FROM lexical_records WHERE collection = ?", (collection,)
        ).fetchone()
        language, manifest_json = described
        return LexicalCollection(
            name=collection,
            language=TextLanguage(language),
            chunk_count=chunk_count,
            manifest=LexicalCollectionManifest.model_validate_json(manifest_json)
            if manifest_json
            else None,
        )

    def list_collections(self) -> Sequence[str]:
        rows: list[tuple[str]] = (
            self._reader().execute("SELECT name FROM lexical_collections").fetchall()
        )
        return [name for (name,) in rows]

    @contextmanager
    def _transaction(self) -> Generator[None, None, None]:
        with self._lock:
            self._connection.execute("BEGIN IMMEDIATE")
            try:
                yield
                self._connection.execute("COMMIT")
            except BaseException:
                with suppress(sqlite3.Error):
                    self._connection.execute("ROLLBACK")
                raise

    def _table_of(self, collection: str) -> str:
        return _table_of(self._connection, collection)

    def _table_created_for(self, collection: str, language: TextLanguage) -> str:
        try:
            return self._table_of(collection)
        except LexicalCollectionNotFoundError:
            table_name = fts_table_for(collection)
            self._connection.execute(create_fts_table(table_name, language))
            self._connection.execute(
                "INSERT INTO lexical_collections (name, table_name, language) VALUES (?, ?, ?)",
                (collection, table_name, language.value),
            )
            return table_name

    def _replace_chunks(self, collection: str, table_name: str, chunks: Sequence[Chunk]) -> None:
        chunk_ids = [chunk.chunk_id for chunk in chunks]
        self._remove_from_index(table_name, self._stored_rows(collection, chunk_ids))
        self._connection.executemany(
            UPSERT_RECORD,
            [
                (
                    collection,
                    chunk.chunk_id,
                    chunk.concept.concept_type,
                    chunk.concept.status,
                    chunk.concept.trust_tier,
                    json.dumps(chunk.concept.tags),
                    stale_after_timestamp(chunk.concept),
                    chunk.model_dump_json(),
                    root_folder_of(chunk.concept_path),
                )
                for chunk in chunks
            ],
        )
        row_ids = self._row_ids_by_chunk_id(collection, chunk_ids)
        self._connection.executemany(
            insert_fts_row(table_name),
            [(row_ids[chunk.chunk_id], *indexed_columns(chunk)) for chunk in chunks],
        )

    def _remove_from_index(self, table_name: str, stored_rows: Sequence[StoredRow]) -> None:
        self._connection.executemany(
            delete_fts_row(table_name),
            [
                (row_id, *indexed_columns(Chunk.model_validate_json(chunk_json)))
                for row_id, chunk_json in stored_rows
            ],
        )

    def _stored_rows(self, collection: str, chunk_ids: Sequence[str]) -> list[StoredRow]:
        return [
            row
            for batch in batches_of_bound_values(chunk_ids)
            for row in self._connection.execute(
                "SELECT row_id, chunk_json FROM lexical_records "
                f"WHERE collection = ? AND chunk_id IN ({placeholders(len(batch))})",
                (collection, *batch),
            ).fetchall()
        ]

    def _row_ids_by_chunk_id(self, collection: str, chunk_ids: Sequence[str]) -> dict[str, int]:
        return {
            chunk_id: row_id
            for batch in batches_of_bound_values(chunk_ids)
            for row_id, chunk_id in self._connection.execute(
                "SELECT row_id, chunk_id FROM lexical_records "
                f"WHERE collection = ? AND chunk_id IN ({placeholders(len(batch))})",
                (collection, *batch),
            ).fetchall()
        }


def _table_of(connection: sqlite3.Connection, collection: str) -> str:
    row: tuple[str] | None = connection.execute(
        "SELECT table_name FROM lexical_collections WHERE name = ?", (collection,)
    ).fetchone()
    if row is None:
        raise LexicalCollectionNotFoundError(collection=collection)
    return row[0]


def _require_full_text_search() -> None:
    if sqlite3.sqlite_version_info < MINIMUM_SQLITE_VERSION:
        raise LexicalStoreOperationError(
            client=STORE_NAME,
            operation="connect",
            cause=(
                f"SQLite {sqlite3.sqlite_version} is older than the "
                f"{MINIMUM_SQLITE_VERSION_TEXT} that FTS5 needs here"
            ),
        )
    probe = sqlite3.connect(":memory:")
    try:
        probe.execute("CREATE VIRTUAL TABLE probe USING fts5(text)")
    except sqlite3.OperationalError as error:
        raise LexicalStoreOperationError(
            client=STORE_NAME,
            operation="connect",
            cause=f"this Python build has no SQLite FTS5 extension: {error}",
        ) from error
    finally:
        probe.close()
