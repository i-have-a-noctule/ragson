from collections.abc import Mapping
from typing import assert_never

from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.rag_strategies.agentic import AgenticRAGStrategy
from rag_sdk.strategies.rag_strategies.evidence_judge import EvidenceJudgeRAGStrategy
from rag_sdk.strategies.rag_strategies.hybrid_bm25 import HybridBM25RAGStrategy
from rag_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from rag_sdk.strategies.rag_strategies.knowledge_graph import KnowledgeGraphRAGStrategy
from rag_sdk.strategies.rag_strategies.multi_query import MultiQueryRAGStrategy
from rag_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from rag_sdk.strategies.schemas import (
    StrategyName,
    StrategyParameters,
    StrategyParameterSet,
    StrategyRequirement,
)

REQUIREMENT_UNAVAILABLE_REASONS: Mapping[StrategyRequirement, str] = {
    StrategyRequirement.GRAPH_STORE: (
        "no graph store configured; add a Neo4j connection in Infrastructure"
    ),
    StrategyRequirement.RERANKER: (
        "no reranker configured; assign a rerank provider or the LLM fallback role"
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
        MultiQueryRAGStrategy,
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


def parameters_for(
    parameter_set: StrategyParameterSet, strategy: StrategyName
) -> StrategyParameters:
    match strategy:
        case "simple":
            return parameter_set.simple
        case "hybrid_bm25":
            return parameter_set.hybrid_bm25
        case "hybrid_bm25_rerank":
            return parameter_set.hybrid_bm25_rerank
        case "evidence_judge":
            return parameter_set.evidence_judge
        case "knowledge_graph":
            return parameter_set.knowledge_graph
        case "multi_query":
            return parameter_set.multi_query
        case "agentic":
            return parameter_set.agentic
        case _:
            assert_never(strategy)
