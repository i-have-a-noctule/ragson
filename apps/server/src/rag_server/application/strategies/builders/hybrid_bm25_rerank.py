from typing import override

from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from rag_sdk.strategies.schemas import HybridBM25RerankParameters
from rag_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class HybridBM25RerankStrategyBuilder(StrategyBuilder):
    strategy = "hybrid_bm25_rerank"

    @override
    def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, HybridBM25RerankParameters)
        return HybridBM25RerankRAGStrategy(
            retriever=context.parts.hybrid_retriever(
                parameters=parameters, candidate_count=parameters.rerank_candidate_count
            ),
            reranker=context.parts.components.reranker,
            answer_generator=context.parts.answer_generator(parameters.answer_generator),
            candidate_count=parameters.rerank_candidate_count,
            top_k=parameters.top_k,
            context_selectors=context.parts.context_selectors(parameters),
            tracing=context.parts.tracing,
        )
