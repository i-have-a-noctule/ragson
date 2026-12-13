import pytest

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexStatus
from ragson_server.application.indexes.service import list_indexes
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseNotIngestedError
from ragson_server.application.knowledge_bases.service import (
    ensure_knowledge_bases_ready,
    knowledge_base_infos,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_ingested_harness


async def test_a_collection_still_being_ingested_is_reported_as_not_ready(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    collection = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
    # Ingestion writes the manifest after its last upsert, so a reindex in flight looks like this.
    harness.vector_store.collections[collection].manifest = None

    with pytest.raises(KnowledgeBaseNotIngestedError):
        await ensure_knowledge_bases_ready(
            (DEMO_KNOWLEDGE_BASE_ID,),
            harness.settings,
            harness.vector_store,
            FAKE_EMBEDDINGS_MODEL_NAME,
            (DEFAULT_INDEX_ID,),
        )
    (info,) = await knowledge_base_infos(
        harness.settings, harness.vector_store, FAKE_EMBEDDINGS_MODEL_NAME
    )
    (default_index,) = await list_indexes(
        DEMO_KNOWLEDGE_BASE_ID,
        harness.vector_store_target,
        FAKE_EMBEDDINGS_MODEL_NAME,
        IndexBuildRegistry(),
    )

    assert info.ingested is False
    assert default_index.status is IndexStatus.BUILDING
