from ragson_sdk.reranking.base import Reranker
from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.schemas import (
    HybridBM25RerankParameters,
    RerankerKind,
    StrategyName,
    StrategyParameters,
    StrategyRequirement,
)
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.strategies.unavailable_reasons import (
    NO_DECISION_MODEL_REASON,
    REQUIREMENT_UNAVAILABLE_REASONS,
    unavailable_reason,
)


def reranker_of(kind: RerankerKind, components: StrategyComponents) -> Reranker | None:
    match kind:
        case RerankerKind.MODEL:
            return components.reranker
        case RerankerKind.DECISION:
            return components.decision_reranker


def missing_reranker_reason(kind: RerankerKind) -> str:
    match kind:
        case RerankerKind.MODEL:
            return REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.RERANKER]
        case RerankerKind.DECISION:
            return NO_DECISION_MODEL_REASON


def ensure_strategy_available(
    strategy: StrategyName, parameters: StrategyParameters, components: StrategyComponents
) -> None:
    """The components of this run meet the strategy, the reranker its parameters choose included."""
    reason = unavailable_reason(strategy, satisfied_requirements=components.satisfied_requirements)
    if (
        reason is None
        and isinstance(parameters, HybridBM25RerankParameters)
        and reranker_of(parameters.reranker, components) is None
    ):
        reason = missing_reranker_reason(parameters.reranker)
    if reason is not None:
        raise StrategyUnavailableError(strategy=strategy, reason=reason)
