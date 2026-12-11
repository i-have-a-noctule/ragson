from typing import override

from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.rag_strategies.knowledge_graph import KnowledgeGraphRAGStrategy
from rag_sdk.strategies.schemas import KnowledgeGraphParameters
from rag_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class KnowledgeGraphStrategyBuilder(StrategyBuilder):
    strategy = "knowledge_graph"

    @override
    def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, KnowledgeGraphParameters)
        return KnowledgeGraphRAGStrategy(
            retriever=context.parts.enriched(context.parts.graph_retriever(parameters)),
            answer_generator=context.parts.answer_generator(parameters),
            top_k=parameters.top_k,
            context_selectors=context.parts.context_selectors(parameters),
            search_tool=context.parts.search_tool(parameters, context.query.knowledge_base_ids),
            tracing=context.parts.tracing,
        )
