from collections.abc import Sequence

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.strategies.errors import ScopeNotFilterableError
from ragson_server.application.strategies.schemas import StrategyComponents

ROOT_FOLDERS_FIELD = "root folders"
CONCEPT_ATTRIBUTES_FIELD = "concept attributes"


def scoped_field_of(concept_filter: ConceptFilter) -> str:
    """The part of a scope that needs the newest record format, named for the user."""
    return ROOT_FOLDERS_FIELD if concept_filter.root_folders else CONCEPT_ATTRIBUTES_FIELD


async def ensure_scope_filterable(
    concept_filter: ConceptFilter | None,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    *,
    contender_name: str | None = None,
) -> None:
    """Refuses a scope that an index written in an older record format can not filter."""
    if concept_filter is None:
        return
    for knowledge_base_id in knowledge_base_ids:
        manifest = await components.vector_store.read_manifest(
            collection_name_for(knowledge_base_id, components.embedding_model.model_name, index_id)
        )
        if manifest is not None and not manifest.can_filter(concept_filter):
            raise ScopeNotFilterableError(
                index_id=index_id,
                scoped_field=scoped_field_of(concept_filter),
                contender_name=contender_name,
            )
