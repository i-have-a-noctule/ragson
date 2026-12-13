import pytest

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexStatus
from ragson_server.application.indexes.service import list_indexes
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseNotIngestedError
from ragson_server.application.knowledge_bases.service import (
    DefaultIndexReading,
    ensure_knowledge_bases_ready,
    knowledge_base_infos,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_ingested_harness

DEMO_COLLECTION = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)


async def ensure_demo_ready(harness: TestHarness) -> None:
    await ensure_knowledge_bases_ready(
        (DEMO_KNOWLEDGE_BASE_ID,),
        harness.settings,
        harness.vector_store,
        harness.lexical_store,
        FAKE_EMBEDDINGS_MODEL_NAME,
        (DEFAULT_INDEX_ID,),
        vector_store_connection_id=harness.vector_store_connection_id,
    )


async def test_an_ingested_index_is_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)

    await ensure_demo_ready(harness)


async def test_a_collection_still_being_ingested_is_reported_as_not_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    # Ingestion writes the manifest after its last upsert, so a reindex in flight looks like this.
    harness.vector_store.collections[DEMO_COLLECTION].manifest = None

    with pytest.raises(KnowledgeBaseNotIngestedError):
        await ensure_demo_ready(harness)
    (info,) = await knowledge_base_infos(
        harness.settings,
        DefaultIndexReading(
            targets=[harness.vector_store_target],
            defaults=harness.default_indexes,
            requested_embedding_model=None,
            current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
        ),
    )
    (default_index,) = await list_indexes(
        DEMO_KNOWLEDGE_BASE_ID,
        harness.vector_store_target,
        FAKE_EMBEDDINGS_MODEL_NAME,
        IndexBuildRegistry(),
        default_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )

    assert info.ingested is False
    assert default_index.status is IndexStatus.BUILDING


async def test_an_index_marked_building_by_an_incremental_ingestion_is_not_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(update={"building": True})

    with pytest.raises(KnowledgeBaseNotIngestedError) as raised:
        await ensure_demo_ready(harness)
    (default_index,) = await list_indexes(
        DEMO_KNOWLEDGE_BASE_ID,
        harness.vector_store_target,
        FAKE_EMBEDDINGS_MODEL_NAME,
        IndexBuildRegistry(),
        default_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )

    assert raised.value.knowledge_base_id == DEMO_KNOWLEDGE_BASE_ID
    assert raised.value.index_id == DEFAULT_INDEX_ID
    assert default_index.status is IndexStatus.BUILDING


async def test_an_index_without_its_lexical_collection_is_not_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    await harness.lexical_store.delete_collection(harness.lexical_collection_for(DEMO_COLLECTION))

    with pytest.raises(KnowledgeBaseNotIngestedError):
        await ensure_demo_ready(harness)


async def test_an_index_whose_lexical_manifest_was_cleared_is_not_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    await harness.lexical_store.clear_manifest(harness.lexical_collection_for(DEMO_COLLECTION))

    with pytest.raises(KnowledgeBaseNotIngestedError):
        await ensure_demo_ready(harness)
