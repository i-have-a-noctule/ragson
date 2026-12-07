from typing import override

from rag_sdk.retrieval.retrievers.query_expansion import QueryExpansionRetriever
from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.rag_strategies.multi_query import MultiQueryRAGStrategy
from rag_sdk.strategies.schemas import MultiQueryParameters
from rag_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class MultiQueryStrategyBuilder(StrategyBuilder):
    strategy = "multi_query"

    @override
    def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, MultiQueryParameters)
        return MultiQueryRAGStrategy(
            retriever=QueryExpansionRetriever(
                language_model=context.parts.components.language_model,
                base_retriever=context.parts.vector_retriever(),
                rank_fusion=context.parts.rank_fusion(parameters.rank_fusion_config),
                config=parameters.query_expansion_config,
                tracing=context.parts.tracing,
            ),
            answer_generator=context.parts.answer_generator(parameters.answer_generator),
            top_k=parameters.top_k,
            context_selectors=context.parts.context_selectors(parameters),
            tracing=context.parts.tracing,
        )
