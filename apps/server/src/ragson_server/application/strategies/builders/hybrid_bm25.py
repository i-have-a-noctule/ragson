from typing import override

from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.hybrid_bm25 import HybridBM25RAGStrategy
from ragson_sdk.strategies.schemas import HybridBM25Parameters
from ragson_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class HybridBM25StrategyBuilder(StrategyBuilder):
    strategy = "hybrid_bm25"

    @override
    async def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, HybridBM25Parameters)
        return HybridBM25RAGStrategy(
            retriever=context.parts.enriched(
                context.parts.hybrid_retriever(
                    parameters=parameters, candidate_count=parameters.retriever_candidate_count
                ),
                parameters=parameters,
                fusion=parameters.rank_fusion_config,
            ),
            answer_generator=context.parts.answer_generator(parameters),
            top_k=parameters.top_k,
            passage_pool=await context.parts.passage_pool(parameters, context.query),
            context_selectors=context.parts.context_selectors(parameters),
            diversifier=context.parts.diversifier(parameters, context.query),
            search_tool=await context.parts.search_tool(
                parameters, context.query.knowledge_base_ids
            ),
            tables=await context.parts.tables(parameters, context.query),
            tracing=context.parts.tracing,
        )
