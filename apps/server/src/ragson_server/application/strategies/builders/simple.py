from typing import override

from ragson_sdk.fusion.schemas import RankFusionConfig
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from ragson_sdk.strategies.schemas import SimpleParameters
from ragson_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class SimpleStrategyBuilder(StrategyBuilder):
    strategy = "simple"

    @override
    async def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, SimpleParameters)
        return SimpleRAGStrategy(
            retriever=context.parts.enriched(
                context.parts.vector_retriever(parameters),
                parameters=parameters,
                fusion=RankFusionConfig(),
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
