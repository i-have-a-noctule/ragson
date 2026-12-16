from collections.abc import Sequence

from ragson_sdk.strategies.schemas import StrategyName
from ragson_server.application.entity_graphs.errors import EntityGraphNotReadyError
from ragson_server.application.entity_graphs.schemas import EntityGraphStatus, IndexLocation
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.strategies.schemas import StrategyComponents

ENTITY_GRAPH_STRATEGY: StrategyName = "entity_graph"
INDEXES_TAB = "the Indexes tab of the knowledge base"
PROBLEM_BY_STATUS = {
    EntityGraphStatus.NOT_BUILT: f"does not exist; add it on {INDEXES_TAB}",
    EntityGraphStatus.EXTRACTING: f"is not complete; continue it on {INDEXES_TAB}",
    EntityGraphStatus.BUILDING: "is still building; wait until it is ready",
    EntityGraphStatus.OUT_OF_DATE: f"is out of date; update it on {INDEXES_TAB}",
    EntityGraphStatus.FAILED: f"failed to build; build it again on {INDEXES_TAB}",
}


async def ensure_entity_graph_ready(
    strategy: StrategyName,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    entity_graphs: EntityGraphs,
    *,
    contender_name: str | None = None,
) -> None:
    """A graph belongs to one index, so the check of the components alone can not see it."""
    if strategy != ENTITY_GRAPH_STRATEGY:
        return
    for knowledge_base_id in knowledge_base_ids:
        summary = await entity_graphs.summary(
            IndexLocation(
                knowledge_base_id=knowledge_base_id,
                index_id=index_id,
                embedding_model=components.embedding_model.model_name,
                vector_store=components.vector_store,
                vector_store_connection_id=components.vector_store_connection_id,
            )
        )
        if summary.status is not EntityGraphStatus.READY:
            raise EntityGraphNotReadyError(
                index_id=index_id,
                problem=PROBLEM_BY_STATUS[summary.status],
                contender_name=contender_name,
            )
