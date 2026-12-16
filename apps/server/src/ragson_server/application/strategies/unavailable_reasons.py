from collections.abc import Mapping

from ragson_sdk.strategies.catalog import unmet_requirements
from ragson_sdk.strategies.schemas import StrategyName, StrategyRequirement

REQUIREMENT_UNAVAILABLE_REASONS: Mapping[StrategyRequirement, str] = {
    StrategyRequirement.GRAPH_STORE: (
        "no graph store configured; add a graph store connection in Storage"
    ),
    StrategyRequirement.RERANKER: (
        "no rerank model ready; choose one for the Rerank role in Models, or wait for its download"
    ),
    StrategyRequirement.EVIDENCE_JUDGE: "no judge model configured; assign the judge LLM role",
}
NO_DECISION_MODEL_REASON = (
    "no decision model configured; choose a rerank decision model for the contender, or one "
    "for the Decision role in Models"
)
ROUTING_NEEDS_DECISION_MODEL_REASON = (
    "routing needs a decision model; choose a routing model for the contender, or one for "
    "the Decision role in Models"
)


def unavailable_reason(
    strategy: StrategyName, *, satisfied_requirements: frozenset[StrategyRequirement]
) -> str | None:
    unmet = sorted(unmet_requirements(strategy, satisfied_requirements=satisfied_requirements))
    if not unmet:
        return None
    return REQUIREMENT_UNAVAILABLE_REASONS[unmet[0]]
