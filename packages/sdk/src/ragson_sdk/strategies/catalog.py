from collections.abc import Mapping

from ragson_sdk.core.parameters import describe_parameters
from ragson_sdk.query_enrichment.schemas import (
    ENRICHMENT_ORDER,
    EnrichmentTechnique,
    QueryEnrichmentConfig,
)
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.agentic import AgenticRAGStrategy
from ragson_sdk.strategies.rag_strategies.evidence_judge import EvidenceJudgeRAGStrategy
from ragson_sdk.strategies.rag_strategies.hybrid_bm25 import HybridBM25RAGStrategy
from ragson_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from ragson_sdk.strategies.rag_strategies.knowledge_graph import KnowledgeGraphRAGStrategy
from ragson_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from ragson_sdk.strategies.schemas import (
    STRATEGY_PARAMETER_MODELS,
    StrategyName,
    StrategyParameterCatalog,
    StrategyRequirement,
)

REQUIREMENT_UNAVAILABLE_REASONS: Mapping[StrategyRequirement, str] = {
    StrategyRequirement.GRAPH_STORE: (
        "no graph store configured; add a graph store connection in Storage"
    ),
    StrategyRequirement.RERANKER: (
        "no rerank model ready; choose one for the Rerank role in Models, or wait for its download"
    ),
    StrategyRequirement.EVIDENCE_JUDGE: "no judge model configured; assign the judge LLM role",
}

ALL_STRATEGY_REQUIREMENTS = frozenset(StrategyRequirement)

STRATEGY_CLASSES: dict[StrategyName, type[RAGStrategy]] = {
    strategy_class.name: strategy_class
    for strategy_class in (
        SimpleRAGStrategy,
        HybridBM25RAGStrategy,
        HybridBM25RerankRAGStrategy,
        EvidenceJudgeRAGStrategy,
        KnowledgeGraphRAGStrategy,
        AgenticRAGStrategy,
    )
}


def available_strategies() -> list[StrategyName]:
    return sorted(STRATEGY_CLASSES)


def unmet_requirements(
    strategy: StrategyName, *, satisfied_requirements: frozenset[StrategyRequirement]
) -> frozenset[StrategyRequirement]:
    return STRATEGY_CLASSES[strategy].requirements - satisfied_requirements


def unavailable_reason(
    strategy: StrategyName, *, satisfied_requirements: frozenset[StrategyRequirement]
) -> str | None:
    unmet = sorted(unmet_requirements(strategy, satisfied_requirements=satisfied_requirements))
    if not unmet:
        return None
    return REQUIREMENT_UNAVAILABLE_REASONS[unmet[0]]


def unsupported_enrichments(
    strategy: StrategyName, config: QueryEnrichmentConfig
) -> tuple[EnrichmentTechnique, ...]:
    supported = STRATEGY_CLASSES[strategy].supported_enrichments
    return tuple(technique for technique in config.techniques if technique not in supported)


def _catalog_entry(
    strategy_class: type[RAGStrategy], *, satisfied_requirements: frozenset[StrategyRequirement]
) -> StrategyParameterCatalog:
    reason = unavailable_reason(strategy_class.name, satisfied_requirements=satisfied_requirements)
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
        available=reason is None,
        unavailable_reason=reason,
    )


def strategy_catalog(
    *, satisfied_requirements: frozenset[StrategyRequirement]
) -> list[StrategyParameterCatalog]:
    return [
        _catalog_entry(strategy_class, satisfied_requirements=satisfied_requirements)
        for strategy_class in STRATEGY_CLASSES.values()
    ]
