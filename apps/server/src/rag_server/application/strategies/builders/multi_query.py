from typing import override

from rag_sdk.query_transformation.factory import build_query_transformer
from rag_sdk.query_transformation.schemas import QueryTransformerName
from rag_sdk.retrieval.retrievers.transformed_query import TransformedQueryRetriever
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
        parts = context.parts
        return MultiQueryRAGStrategy(
            retriever=TransformedQueryRetriever(
                transformer=build_query_transformer(
                    QueryTransformerName.MULTI_QUERY,
                    language_model=parts.components.language_model,
                    tracing=parts.tracing,
                ),
                base_retriever=parts.vector_retriever(),
                rank_fusion=parts.rank_fusion(parameters.rank_fusion_config),
                config=parameters.transformed_query_config,
                tracing=parts.tracing,
            ),
            answer_generator=parts.answer_generator(parameters.answer_generator),
            top_k=parameters.top_k,
            context_selectors=parts.context_selectors(parameters),
            tracing=parts.tracing,
        )
