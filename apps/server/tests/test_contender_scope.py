import pytest

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import CONCEPT_FILTER_RECORD_FORMAT_VERSION
from ragson_server.application.strategies.errors import ScopeNotFilterableError
from ragson_server.application.strategies.scope import ensure_scope_filterable
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_ingested_harness


async def test_a_scope_the_index_can_not_filter_is_refused_before_the_run(tmp_path):
    harness, _pipeline = build_ingested_harness(tmp_path)
    components = harness.components
    collection = collection_name_for(
        DEMO_KNOWLEDGE_BASE_ID, components.embedding_model.model_name, DEFAULT_INDEX_ID
    )
    stored = harness.vector_store.collections[collection]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(
        update={"record_format_version": CONCEPT_FILTER_RECORD_FORMAT_VERSION}
    )

    with pytest.raises(ScopeNotFilterableError, match="Scoped limits its scope by root folders"):
        await ensure_scope_filterable(
            ConceptFilter(root_folders=("concepts",)),
            components,
            [DEMO_KNOWLEDGE_BASE_ID],
            DEFAULT_INDEX_ID,
            contender_name="Scoped",
        )
    await ensure_scope_filterable(
        ConceptFilter(statuses=("stable",)),
        components,
        [DEMO_KNOWLEDGE_BASE_ID],
        DEFAULT_INDEX_ID,
    )
    await ensure_scope_filterable(None, components, [DEMO_KNOWLEDGE_BASE_ID], DEFAULT_INDEX_ID)
