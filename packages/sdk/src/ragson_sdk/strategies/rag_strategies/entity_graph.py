from ragson_sdk.strategies.base import RetrieveAndAnswerStrategy
from ragson_sdk.strategies.pipeline import (
    ANSWER,
    SELECT,
    VECTOR,
    ModelCallSpec,
    PipelineStageSpec,
)
from ragson_sdk.strategies.schemas import StrategyRequirement

FACT_SEARCH = PipelineStageSpec(
    id="facts", label="Fact search", kind="retrieval", parameter_names=("linked_fact_count",)
)
FACT_FILTER = PipelineStageSpec(
    id="fact_filter",
    label="Fact filter",
    kind="model",
    model_call=ModelCallSpec(
        role="once", does="Drops the linked facts that do not help to answer the question."
    ),
    parameter_names=("fact_filter",),
)
GRAPH_RANK = PipelineStageSpec(
    id="graph_rank",
    label="Graph rank",
    kind="scoring",
    parameter_names=("damping", "passage_seed_weight"),
)


class EntityGraphRAGStrategy(RetrieveAndAnswerStrategy):
    name = "entity_graph"
    label = "Entity graph"
    short_label = "Entities"
    description = (
        "Starts at the facts that match the question and walks the graph of entities to the "
        "passages that they connect. Each index needs its own entity graph."
    )
    pipeline = ((FACT_SEARCH, VECTOR), (FACT_FILTER,), (GRAPH_RANK,), (SELECT,), (ANSWER,))
    requirements = frozenset({StrategyRequirement.GRAPH_STORE})
