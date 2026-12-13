import asyncio
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ConceptFilter
from ragson_sdk.integrations.sqlite_fts5.lexical_store import SqliteFts5LexicalStore
from ragson_sdk.integrations.sqlite_fts5.schema import MAXIMUM_MATCH_TERMS, match_expression
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollectionManifest,
    LexicalColumnWeights,
    LexicalCopyRequest,
    LexicalDeletionRequest,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)

COLLECTION = "knowledge_base_demo_0123456789"
LEGACY_RECORDS_TABLE = """
CREATE TABLE lexical_records (
    row_id INTEGER PRIMARY KEY,
    collection TEXT NOT NULL,
    chunk_id TEXT NOT NULL,
    concept_type TEXT,
    status TEXT NOT NULL,
    trust_tier TEXT NOT NULL,
    tags_json TEXT NOT NULL,
    stale_after_timestamp REAL NOT NULL,
    chunk_json TEXT NOT NULL,
    UNIQUE (collection, chunk_id)
)"""


def _chunk(
    chunk_id: str,
    text: str,
    *,
    heading_path: str | None = None,
    concept: ConceptAttributes | None = None,
    concept_path: str | None = None,
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo",
        concept_path=concept_path or f"concepts/{chunk_id}.md",
        ordinal=0,
        heading_path=heading_path,
        text=text,
        content_hash=chunk_id,
        concept=concept or ConceptAttributes(),
    )


@pytest.fixture
async def store(tmp_path: Path):
    lexical_store = SqliteFts5LexicalStore(database_path=tmp_path / "lexical.sqlite3")
    await lexical_store.connect()
    yield lexical_store
    await lexical_store.close()


async def _upsert(
    store: SqliteFts5LexicalStore,
    *chunks: Chunk,
    language: TextLanguage = TextLanguage.ENGLISH,
) -> None:
    await store.upsert(
        LexicalUpsertRequest(collection=COLLECTION, language=language, chunks=chunks)
    )


async def _search_ids(store: SqliteFts5LexicalStore, query: str, **options: object) -> list[str]:
    request = LexicalSearchRequest.model_validate(
        {"collection": COLLECTION, "query": query, "top_k": 10, **options}
    )
    return [chunk.chunk_id for chunk in await store.search(request)]


async def test_reports_reachable_and_its_sqlite_version(store: SqliteFts5LexicalStore):
    assert await store.is_reachable()
    assert await store.server_version()


async def test_upsert_of_the_same_chunk_twice_keeps_one_row(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "solar panels"))
    await _upsert(store, _chunk("a", "wind turbines"))

    described = await store.describe_collection(COLLECTION)
    assert described is not None
    assert described.chunk_count == 1
    assert await _search_ids(store, "wind") == ["a"]
    assert await _search_ids(store, "solar") == []


async def test_search_ranks_by_bm25_with_scores_in_the_unit_interval(store: SqliteFts5LexicalStore):
    await _upsert(
        store,
        _chunk("strong", "solar solar solar energy"),
        _chunk("weak", "solar energy is one of many energy sources among others"),
        _chunk("none", "coal mining"),
    )

    results = await store.search(
        LexicalSearchRequest(collection=COLLECTION, query="solar", top_k=10)
    )

    assert [chunk.chunk_id for chunk in results] == ["strong", "weak"]
    assert results[0].score == 1.0
    assert 0 < results[1].score < 1


async def test_english_collections_stem_words(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "running the panels"))

    assert await _search_ids(store, "run panel") == ["a"]


async def test_fts5_syntax_in_the_query_is_plain_text(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "solar near wind"))

    assert await _search_ids(store, 'solar* NEAR("wind" OR) -"coal') == ["a"]
    assert await _search_ids(store, '"*") (') == []


def test_match_expression_quotes_each_word():
    assert match_expression('solar "wind"*') == '"solar" OR "wind"'
    assert match_expression("?!") is None


def test_match_expression_drops_repeated_words_and_keeps_at_most_the_cap():
    assert match_expression("solar wind solar wind solar") == '"solar" OR "wind"'
    words = [f"word{number}" for number in range(MAXIMUM_MATCH_TERMS + 50)]

    expression = match_expression(" ".join(words + words))

    assert expression is not None
    assert expression.split(" OR ") == [f'"{word}"' for word in words[:MAXIMUM_MATCH_TERMS]]


async def test_searches_run_side_by_side_on_a_wal_database(tmp_path: Path):
    database_path = tmp_path / "lexical.sqlite3"
    lexical_store = SqliteFts5LexicalStore(database_path=database_path)
    await lexical_store.connect()
    await lexical_store.upsert(
        LexicalUpsertRequest(
            collection=COLLECTION,
            language=TextLanguage.ENGLISH,
            chunks=(_chunk("a", "solar panels"), _chunk("b", "wind turbines")),
        )
    )
    writer = sqlite3.connect(database_path, isolation_level=None)
    writer.execute("BEGIN IMMEDIATE")
    writer.execute("DELETE FROM lexical_records")

    try:
        results = await asyncio.gather(
            *(
                lexical_store.search(
                    LexicalSearchRequest(collection=COLLECTION, query="solar", top_k=5)
                )
                for _ in range(16)
            )
        )
    finally:
        writer.execute("ROLLBACK")
        writer.close()
    with closing(sqlite3.connect(database_path)) as inspector:
        (journal_mode,) = inspector.execute("PRAGMA journal_mode").fetchone()
    await lexical_store.close()

    assert journal_mode == "wal"
    assert all([chunk.chunk_id for chunk in found] == ["a"] for found in results)


async def test_close_closes_every_read_connection(tmp_path: Path):
    database_path = tmp_path / "lexical.sqlite3"
    lexical_store = SqliteFts5LexicalStore(database_path=database_path)
    await lexical_store.connect()
    await lexical_store.upsert(
        LexicalUpsertRequest(
            collection=COLLECTION, language=TextLanguage.ENGLISH, chunks=(_chunk("a", "solar"),)
        )
    )
    await asyncio.gather(*(lexical_store.describe_collection(COLLECTION) for _ in range(8)))

    await lexical_store.close()

    # SQLite removes the write-ahead log only when the last connection to the file closes.
    assert not database_path.with_name("lexical.sqlite3-wal").exists()


async def test_column_weights_change_the_order(store: SqliteFts5LexicalStore):
    await _upsert(
        store,
        _chunk("in_text", "battery storage"),
        _chunk("in_heading", "other words here", heading_path="Battery"),
    )

    heading_first = await _search_ids(
        store, "battery", column_weights=LexicalColumnWeights(text=0.1, heading=10)
    )
    text_only = await _search_ids(store, "battery", column_weights=LexicalColumnWeights(heading=0))

    assert heading_first == ["in_heading", "in_text"]
    assert text_only == ["in_text"]


async def test_concept_filter_runs_in_sql(store: SqliteFts5LexicalStore):
    yesterday = datetime.now(UTC) - timedelta(days=1)
    await _upsert(
        store,
        _chunk("guide", "solar", concept=ConceptAttributes(concept_type="guide", tags=("pv",))),
        _chunk("faq", "solar", concept=ConceptAttributes(concept_type="faq", tags=("wind",))),
        _chunk("stale", "solar", concept=ConceptAttributes(stale_after=yesterday)),
    )

    by_type = await _search_ids(
        store, "solar", concept_filter=ConceptFilter(concept_types=("faq",))
    )
    by_tag = await _search_ids(store, "solar", concept_filter=ConceptFilter(tags=("pv",)))
    fresh = await _search_ids(store, "solar", concept_filter=ConceptFilter(exclude_stale=True))

    assert by_type == ["faq"]
    assert by_tag == ["guide"]
    assert sorted(fresh) == ["faq", "guide"]


async def test_root_folder_filter_runs_in_sql(store: SqliteFts5LexicalStore):
    await _upsert(
        store,
        _chunk("policy", "refund", concept_path="policies/refunds.md"),
        _chunk("deal", "refund", concept_path="sales/deal.md"),
        _chunk("readme", "refund", concept_path="readme.md"),
    )

    routed = await _search_ids(
        store, "refund", concept_filter=ConceptFilter(root_folders=("policies",))
    )

    assert routed == ["policy"]


async def test_a_store_without_the_root_folder_column_gets_it_filled(tmp_path: Path):
    database_path = tmp_path / "lexical.sqlite3"
    chunk = _chunk("policy", "refund", concept_path="policies/refunds.md")
    with sqlite3.connect(database_path) as connection:
        connection.execute(LEGACY_RECORDS_TABLE)
        connection.execute(
            "INSERT INTO lexical_records (collection, chunk_id, status, trust_tier, tags_json, "
            "stale_after_timestamp, chunk_json) VALUES (?, ?, 'stable', 'unverified', '[]', 0, ?)",
            (COLLECTION, chunk.chunk_id, chunk.model_dump_json()),
        )
    connection.close()

    store = SqliteFts5LexicalStore(database_path=database_path)
    await store.connect()
    await store.close()

    with sqlite3.connect(database_path) as connection:
        stored_folders = (connection.execute("SELECT root_folder FROM lexical_records")).fetchall()
    connection.close()
    assert stored_folders == [("policies",)]


async def test_delete_chunks_removes_them_from_the_index(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "solar"), _chunk("b", "solar wind"))

    await store.delete_chunks(LexicalDeletionRequest(collection=COLLECTION, chunk_ids=("a",)))

    assert await _search_ids(store, "solar") == ["b"]


async def test_delete_collection_leaves_nothing(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "solar"))

    await store.delete_collection(COLLECTION)

    assert await store.list_collections() == ()
    assert await store.describe_collection(COLLECTION) is None
    assert await _search_ids(store, "solar") == []


async def test_manifest_and_data_survive_a_reopen(tmp_path: Path):
    database_path = tmp_path / "lexical.sqlite3"
    manifest = LexicalCollectionManifest(
        last_ingested_at=datetime(2026, 12, 8, tzinfo=UTC), language=TextLanguage.SPANISH
    )
    first = SqliteFts5LexicalStore(database_path=database_path)
    await first.connect()
    await first.upsert(
        LexicalUpsertRequest(
            collection=COLLECTION,
            language=TextLanguage.SPANISH,
            chunks=(_chunk("a", "energía solar"),),
            manifest=manifest,
        )
    )
    await first.close()

    reopened = SqliteFts5LexicalStore(database_path=database_path)
    await reopened.connect()
    described = await reopened.describe_collection(COLLECTION)
    found = await reopened.search(
        LexicalSearchRequest(collection=COLLECTION, query="energia", top_k=5)
    )
    await reopened.close()

    assert described is not None
    assert described.manifest == manifest
    assert described.language is TextLanguage.SPANISH
    assert [chunk.chunk_id for chunk in found] == ["a"]


async def test_copy_collection_builds_a_searchable_copy(store: SqliteFts5LexicalStore):
    await _upsert(store, _chunk("a", "solar"))

    await store.copy_collection(LexicalCopyRequest(source=COLLECTION, target="copy"))

    copied = await store.search(LexicalSearchRequest(collection="copy", query="solar", top_k=5))
    assert [chunk.chunk_id for chunk in copied] == ["a"]
    assert await store.list_collections() == ("copy", COLLECTION)


async def test_clear_manifest_keeps_the_chunks(store: SqliteFts5LexicalStore):
    await store.upsert(
        LexicalUpsertRequest(
            collection=COLLECTION,
            language=TextLanguage.ENGLISH,
            chunks=(_chunk("a", "solar"),),
            manifest=LexicalCollectionManifest(
                last_ingested_at=datetime(2026, 12, 8, tzinfo=UTC), language=TextLanguage.ENGLISH
            ),
        )
    )

    await store.clear_manifest(COLLECTION)

    described = await store.describe_collection(COLLECTION)
    assert described is not None
    assert described.manifest is None
    assert described.chunk_count == 1
