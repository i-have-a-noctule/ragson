from typing import override

from ragson_sdk.reranking.base import Reranker
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.catalog import REQUIREMENT_UNAVAILABLE_REASONS
from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from ragson_sdk.strategies.schemas import (
    HybridBM25RerankParameters,
    RerankerKind,
    StrategyRequirement,
)
from ragson_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)
from ragson_server.application.strategies.schemas import StrategyComponents

NO_DECISION_MODEL_REASON = (
    "no decision model configured; choose one for the Decision role in Models"
)


def chosen_reranker(kind: RerankerKind, components: StrategyComponents) -> Reranker:
    match kind:
        case RerankerKind.MODEL:
            reranker = components.reranker
            missing_reason = REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.RERANKER]
        case RerankerKind.DECISION:
            reranker = components.decision_reranker
            missing_reason = NO_DECISION_MODEL_REASON
    if reranker is None:
        raise StrategyUnavailableError(
            strategy=HybridBM25RerankRAGStrategy.name, reason=missing_reason
        )
    return reranker


class HybridBM25RerankStrategyBuilder(StrategyBuilder):
    strategy = "hybrid_bm25_rerank"

    @override
    async def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, HybridBM25RerankParameters)
        return HybridBM25RerankRAGStrategy(
            retriever=context.parts.enriched(
                context.parts.hybrid_retriever(
                    parameters=parameters, candidate_count=parameters.rerank_candidate_count
                )
            ),
            reranker=chosen_reranker(parameters.reranker, context.parts.components),
            answer_generator=context.parts.answer_generator(parameters),
            candidate_count=parameters.rerank_candidate_count,
            top_k=parameters.top_k,
            context_selectors=context.parts.context_selectors(parameters),
            diversifier=context.parts.diversifier(parameters, context.query),
            search_tool=await context.parts.search_tool(
                parameters, context.query.knowledge_base_ids
            ),
            tracing=context.parts.tracing,
        )
