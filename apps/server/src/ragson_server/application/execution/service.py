from collections.abc import Iterable, Sequence

from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.catalog import unavailable_reason
from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.schemas import (
    ProviderProvenance,
    RAGQuery,
    RAGResult,
    StrategyName,
    StrategyRequirement,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.schemas import ExecutionScope, ObservationUpdate, RootObservationRequest
from ragson_server.application.execution.trace_attributes import (
    query_metadata,
    query_tags,
    result_metadata,
)


async def execute_query(
    query: RAGQuery,
    *,
    strategy: RAGStrategy,
    provenance: Sequence[ProviderProvenance],
    tracing: TracingRuntime,
    scope: ExecutionScope | None = None,
) -> RAGResult:
    execution_scope = scope or ExecutionScope(mode="single")
    root_request = RootObservationRequest(
        name=f"rag.{query.strategy}",
        input=query.query,
        metadata=query_metadata(query, provenance, strategy.model_name),
        tags=query_tags(query, provenance, execution_scope),
        session_id=execution_scope.session_id,
    )
    with tracing.root_observation(root_request) as root:
        try:
            result = await strategy.execute(query)
        except RagSdkError as error:
            root.update(ObservationUpdate(output={"error": str(error)}))
            raise
        result = result.model_copy(
            update={"trace_id": root.trace_id, "providers_used": tuple(provenance)}
        )
        root.update(ObservationUpdate(output=result.answer, metadata=result_metadata(result)))
        return result


def ensure_strategies_available(
    strategies: Iterable[StrategyName], *, satisfied_requirements: frozenset[StrategyRequirement]
) -> None:
    for strategy in strategies:
        reason = unavailable_reason(strategy, satisfied_requirements=satisfied_requirements)
        if reason is not None:
            raise StrategyUnavailableError(strategy=strategy, reason=reason)
