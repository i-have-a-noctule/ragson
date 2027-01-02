from typing import override

from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.evidence_judge import EvidenceJudgeRAGStrategy
from ragson_sdk.strategies.schemas import EvidenceJudgeParameters
from ragson_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class EvidenceJudgeStrategyBuilder(StrategyBuilder):
    strategy = "evidence_judge"

    @override
    async def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, EvidenceJudgeParameters)
        return EvidenceJudgeRAGStrategy(
            retriever=context.parts.enriched(
                context.parts.hybrid_retriever(
                    parameters=parameters, candidate_count=parameters.judge_candidate_count
                ),
                parameters=parameters,
                fusion=parameters.rank_fusion_config,
            ),
            reranker=context.parts.components.evidence_judge_reranker,
            answer_generator=context.parts.answer_generator(parameters),
            candidate_count=parameters.judge_candidate_count,
            top_k=parameters.top_k,
            context_selectors=context.parts.context_selectors(
                parameters, drops_judged_irrelevant=parameters.drop_irrelevant_passages
            ),
            rerank_temperature=parameters.judge_temperature,
            diversifier=context.parts.diversifier(parameters, context.query),
            search_tool=await context.parts.search_tool(
                parameters, context.query.knowledge_base_ids
            ),
            tables=await context.parts.tables(parameters, context.query),
            tracing=context.parts.tracing,
        )
