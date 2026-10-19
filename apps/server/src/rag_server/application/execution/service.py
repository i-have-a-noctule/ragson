from collections.abc import Iterable, Mapping, Sequence

from pydantic import JsonValue, TypeAdapter

from rag_sdk.core.errors import RagSdkError
from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.catalog import STRATEGY_CLASSES, parameters_for, unavailable_reason
from rag_sdk.strategies.errors import StrategyUnavailableError
from rag_sdk.strategies.schemas import (
    ParameterSpec,
    ProviderProvenance,
    RAGQuery,
    RAGResult,
    StrategyName,
    StrategyParameterCatalog,
    StrategyParameters,
    StrategyParameterSet,
    StrategyRequirement,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.schemas import ExecutionScope, ObservationUpdate, RootObservationRequest
from rag_server.application.execution.trace_attributes import (
    query_metadata,
    query_tags,
    result_metadata,
)

PARAMETER_SCHEMA_FIELDS = {
    "exclusiveMinimum": "exclusive_minimum",
}

parameter_spec_adapter = TypeAdapter(ParameterSpec)


def execute_query(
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
            result = strategy.execute(query)
        except RagSdkError as error:
            root.update(ObservationUpdate(output={"error": str(error)}))
            raise
        result = result.model_copy(
            update={"trace_id": root.trace_id, "providers_used": tuple(provenance)}
        )
        root.update(ObservationUpdate(output=result.answer, metadata=result_metadata(result)))
        return result


def _describe_parameter(name: str, property_schema: Mapping[str, JsonValue]) -> ParameterSpec:
    renamed_schema = {
        PARAMETER_SCHEMA_FIELDS.get(schema_key, schema_key): schema_value
        for schema_key, schema_value in property_schema.items()
    }
    return parameter_spec_adapter.validate_python({**renamed_schema, "name": name})


def _describe_strategy_parameters(
    parameters_class: type[StrategyParameters],
) -> list[ParameterSpec]:
    property_schemas: dict[str, dict[str, JsonValue]] = parameters_class.model_json_schema()[
        "properties"
    ]
    return [
        _describe_parameter(name, property_schema)
        for name, property_schema in property_schemas.items()
    ]


def describe_strategy_parameters(
    *, satisfied_requirements: frozenset[StrategyRequirement]
) -> list[StrategyParameterCatalog]:
    defaults = StrategyParameterSet()
    catalogs = []
    for strategy in STRATEGY_CLASSES:
        reason = unavailable_reason(strategy, satisfied_requirements=satisfied_requirements)
        catalogs.append(
            StrategyParameterCatalog(
                strategy=strategy,
                parameters=_describe_strategy_parameters(type(parameters_for(defaults, strategy))),
                available=reason is None,
                unavailable_reason=reason,
            )
        )
    return catalogs


def ensure_strategies_available(
    strategies: Iterable[StrategyName], *, satisfied_requirements: frozenset[StrategyRequirement]
) -> None:
    for strategy in strategies:
        reason = unavailable_reason(strategy, satisfied_requirements=satisfied_requirements)
        if reason is not None:
            raise StrategyUnavailableError(strategy=strategy, reason=reason)
