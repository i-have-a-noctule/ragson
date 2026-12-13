from datetime import UTC, datetime

from structlog.testing import capture_logs

from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollectionManifest,
    LexicalCopyRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.testing.lexical_stores import FakeLexicalStore
from ragson_sdk.vector_stores.naming import collection_name_for, lexical_collection_name_for
from ragson_server.application.knowledge_bases.lexical_migration import migrate_lexical_collections
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle

ACTIVE_STORE = "env:qdrant"


async def legacy_lexical_store(collection: str) -> FakeLexicalStore:
    lexical_store = FakeLexicalStore()
    await lexical_store.upsert(
        LexicalUpsertRequest(
            collection=collection,
            language=TextLanguage.ENGLISH,
            manifest=LexicalCollectionManifest(
                last_ingested_at=datetime.now(UTC), language=TextLanguage.ENGLISH
            ),
        )
    )
    return lexical_store


async def test_an_unsuffixed_lexical_collection_moves_to_the_name_of_the_active_store():
    vector_collection = collection_name_for("kb", "model", "recursive")
    lexical_store = await legacy_lexical_store(vector_collection)

    migrated = await migrate_lexical_collections(lexical_store, ACTIVE_STORE)

    assert migrated == (vector_collection,)
    assert await lexical_store.list_collections() == (
        lexical_collection_name_for(vector_collection, ACTIVE_STORE),
    )


async def test_a_second_boot_finds_nothing_to_migrate_and_logs_nothing():
    lexical_store = await legacy_lexical_store(collection_name_for("kb", "model"))
    await migrate_lexical_collections(lexical_store, ACTIVE_STORE)

    with capture_logs() as logs:
        migrated = await migrate_lexical_collections(lexical_store, ACTIVE_STORE)

    assert migrated == ()
    assert logs == []


async def test_a_migrated_lexical_collection_keeps_the_index_in_step(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    vector_collection = collection_name_for(
        DEMO_KNOWLEDGE_BASE_ID, harness.embedding_model.model_name
    )
    lexical_collection = harness.lexical_collection_for(vector_collection)
    await harness.lexical_store.copy_collection(
        LexicalCopyRequest(source=lexical_collection, target=vector_collection)
    )
    await harness.lexical_store.delete_collection(lexical_collection)

    await migrate_lexical_collections(harness.lexical_store, harness.vector_store_connection_id)
    report = await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )

    assert report.skipped_unchanged is True
