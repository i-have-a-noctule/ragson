from typing import override

from ragson_sdk.strategies.agent_tools.base import AgentTool
from ragson_sdk.strategies.agent_tools.follow_links import FollowLinksTool
from ragson_sdk.strategies.agent_tools.read_concept import ReadConceptTool
from ragson_sdk.strategies.agent_tools.search import SearchTool
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.rag_strategies.just_grep import JustGrepRAGStrategy
from ragson_sdk.strategies.schemas import JustGrepParameters
from ragson_server.application.strategies.builders.base import (
    StrategyBuildContext,
    StrategyBuilder,
    strategy_parameters,
)


class JustGrepStrategyBuilder(StrategyBuilder):
    strategy = "just_grep"

    @override
    async def build(self, context: StrategyBuildContext) -> RAGStrategy:
        parameters = strategy_parameters(context.query, JustGrepParameters)
        parts = context.parts
        concept_lookup = parts.resources.concept_lookup
        tools: list[AgentTool] = [
            SearchTool(
                search_retriever=parts.hybrid_retriever(
                    parameters=parameters, candidate_count=parameters.retriever_candidate_count
                ),
                search_result_count=parameters.search_result_count,
                vocabulary=await parts.vocabulary(context.query.knowledge_base_ids),
            ),
            ReadConceptTool(concept_lookup=concept_lookup),
        ]
        if parts.components.graph_store is not None:
            tools.append(
                FollowLinksTool(
                    concept_lookup=concept_lookup, graph_store=parts.components.graph_store
                )
            )
        tools.extend(
            await parts.resources.optional_agent_tools.for_query(
                context.query, parts.components, parameters, concept_lookup
            )
        )
        return JustGrepRAGStrategy(
            language_model=parts.components.language_model,
            tools=tools,
            parameters=parameters,
            question_enrichment=parts.enrichment,
            approach_text=parts.approach_text,
            tracing=parts.tracing,
        )
