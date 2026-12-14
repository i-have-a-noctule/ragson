from pathlib import Path

from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.errors import EnrichmentUnavailableError
from ragson_sdk.query_enrichment.factory import build_query_enrichment
from ragson_sdk.query_enrichment.schemas import EnrichmentTechnique, QueryEnrichmentConfig
from ragson_sdk.strategies.catalog import unsupported_enrichments
from ragson_sdk.strategies.errors import EnrichmentUnsupportedError
from ragson_sdk.strategies.schemas import RAGQuery, StrategyName
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.knowledge_bases.root_folders import knowledge_base_root_folders
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.strategies.unavailable_reasons import (
    ROUTING_NEEDS_DECISION_MODEL_REASON,
)


def ensure_query_enrichment_possible(
    strategy: StrategyName, config: QueryEnrichmentConfig, components: StrategyComponents
) -> None:
    unsupported_techniques = unsupported_enrichments(strategy, config)
    if unsupported_techniques:
        raise EnrichmentUnsupportedError(
            strategy=strategy,
            techniques=tuple(technique.value for technique in unsupported_techniques),
        )
    routes_without_decision_model = config.routing is not None and components.decision_model is None
    if routes_without_decision_model:
        raise EnrichmentUnavailableError(
            technique=EnrichmentTechnique.ROUTING, reason=ROUTING_NEEDS_DECISION_MODEL_REASON
        )


def query_enrichment_chain(
    query: RAGQuery, components: StrategyComponents, tracing: TracingRuntime
) -> QueryEnrichmentChain | None:
    ensure_query_enrichment_possible(query.strategy, query.query_enrichment, components)
    return build_query_enrichment(
        query.query_enrichment,
        language_model=components.enrichment_language_model,
        decision_model=components.decision_model,
        temperature=query.parameters.parameters_of(query.strategy).enrichment_temperature,
        tracing=tracing,
    )


def routing_targets(query: RAGQuery, knowledge_bases_directory: Path) -> tuple[str, ...]:
    """The root folders a routed query chooses from; read only when routing is on."""
    if query.query_enrichment.routing is None:
        return ()
    return knowledge_base_root_folders(knowledge_bases_directory, query.knowledge_base_ids)
