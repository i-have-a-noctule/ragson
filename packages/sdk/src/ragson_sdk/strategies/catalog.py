from collections.abc import Mapping

from ragson_sdk.core.parameters import describe_parameters
from ragson_sdk.query_enrichment.schemas import (
    ENRICHMENT_ORDER,
    EnrichmentTechnique,
    QueryEnrichmentConfig,
)
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.entity_graph import EntityGraphRAGStrategy
from ragson_sdk.strategies.rag_strategies.evidence_judge import EvidenceJudgeRAGStrategy
from ragson_sdk.strategies.rag_strategies.hybrid_bm25 import HybridBM25RAGStrategy
from ragson_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from ragson_sdk.strategies.rag_strategies.just_grep import JustGrepRAGStrategy
from ragson_sdk.strategies.rag_strategies.knowledge_graph import KnowledgeGraphRAGStrategy
from ragson_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from ragson_sdk.strategies.schemas import (
    STRATEGY_PARAMETER_MODELS,
    AgentToolNeed,
    AgentToolSummary,
    StrategyName,
    StrategyParameterCatalog,
    StrategyRequirement,
)

STRATEGY_CLASSES: dict[StrategyName, type[RAGStrategy]] = {
    strategy_class.name: strategy_class
    for strategy_class in (
        SimpleRAGStrategy,
        HybridBM25RAGStrategy,
        HybridBM25RerankRAGStrategy,
        EvidenceJudgeRAGStrategy,
        KnowledgeGraphRAGStrategy,
        EntityGraphRAGStrategy,
        JustGrepRAGStrategy,
    )
}


def unmet_requirements(
    strategy: StrategyName, *, satisfied_requirements: frozenset[StrategyRequirement]
) -> frozenset[StrategyRequirement]:
    return STRATEGY_CLASSES[strategy].requirements - satisfied_requirements


def unsupported_enrichments(
    strategy: StrategyName, config: QueryEnrichmentConfig
) -> tuple[EnrichmentTechnique, ...]:
    supported = STRATEGY_CLASSES[strategy].supported_enrichments
    return tuple(technique for technique in config.techniques if technique not in supported)


def _with_availability(
    tool: AgentToolSummary,
    *,
    satisfied_requirements: frozenset[StrategyRequirement],
    requirement_reasons: Mapping[StrategyRequirement, str],
) -> AgentToolSummary:
    lacks_graph_store = (
        tool.need is AgentToolNeed.GRAPH_STORE
        and StrategyRequirement.GRAPH_STORE not in satisfied_requirements
    )
    if not lacks_graph_store:
        return tool
    return tool.model_copy(
        update={"unavailable_reason": requirement_reasons[StrategyRequirement.GRAPH_STORE]}
    )


def _catalog_entry(
    strategy_class: type[RAGStrategy],
    *,
    satisfied_requirements: frozenset[StrategyRequirement],
    requirement_reasons: Mapping[StrategyRequirement, str],
) -> StrategyParameterCatalog:
    unmet = sorted(
        unmet_requirements(strategy_class.name, satisfied_requirements=satisfied_requirements)
    )
    reason = requirement_reasons[unmet[0]] if unmet else None
    return StrategyParameterCatalog(
        strategy=strategy_class.name,
        label=strategy_class.label,
        short_label=strategy_class.short_label,
        description=strategy_class.description,
        pipeline=[list(column) for column in strategy_class.pipeline],
        parameters=describe_parameters(STRATEGY_PARAMETER_MODELS[strategy_class.name]),
        enrichment_techniques=[
            technique
            for technique in ENRICHMENT_ORDER
            if technique in strategy_class.supported_enrichments
        ],
        agent_tools=[
            _with_availability(
                tool,
                satisfied_requirements=satisfied_requirements,
                requirement_reasons=requirement_reasons,
            )
            for tool in strategy_class.agent_tools
        ],
        uses_index=strategy_class.uses_index,
        available=reason is None,
        unavailable_reason=reason,
    )


def strategy_catalog(
    *,
    satisfied_requirements: frozenset[StrategyRequirement],
    requirement_reasons: Mapping[StrategyRequirement, str],
) -> list[StrategyParameterCatalog]:
    """`requirement_reasons` words each unmet requirement for the people who can meet it."""
    return [
        _catalog_entry(
            strategy_class,
            satisfied_requirements=satisfied_requirements,
            requirement_reasons=requirement_reasons,
        )
        for strategy_class in STRATEGY_CLASSES.values()
    ]
