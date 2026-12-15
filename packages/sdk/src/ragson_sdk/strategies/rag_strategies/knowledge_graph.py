from ragson_sdk.strategies.base import RetrieveAndAnswerStrategy
from ragson_sdk.strategies.pipeline import ANSWER, SELECT, VECTOR, PipelineStageSpec
from ragson_sdk.strategies.schemas import StrategyRequirement

VECTOR_SEEDS = PipelineStageSpec(
    id="seeds",
    label="Vector seeds",
    kind="retrieval",
    parameter_names=("seed_chunk_count", *VECTOR.parameter_names),
)
GRAPH_EXPAND = PipelineStageSpec(
    id="graph",
    label="Graph expand",
    kind="scoring",
    parameter_names=("max_hops", "neighbor_score_decay"),
)


class KnowledgeGraphRAGStrategy(RetrieveAndAnswerStrategy):
    name = "knowledge_graph"
    label = "Knowledge graph"
    short_label = "Graph"
    description = "Vector seeds expanded through the concept graph, scores decay per hop."
    pipeline = ((VECTOR_SEEDS,), (GRAPH_EXPAND,), (SELECT,), (ANSWER,))
    requirements = frozenset({StrategyRequirement.GRAPH_STORE})
