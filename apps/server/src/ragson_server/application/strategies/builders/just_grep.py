from typing import override

from ragson_sdk.strategies.agent_tools.base import AgentTool
from ragson_sdk.strategies.agent_tools.follow_links import FollowLinksTool
from ragson_sdk.strategies.agent_tools.glob import GlobTool
from ragson_sdk.strategies.agent_tools.grep import GrepTool
from ragson_sdk.strategies.agent_tools.knowledge_files import KnowledgeFiles
from ragson_sdk.strategies.agent_tools.read_file import ReadFileTool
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
        files = KnowledgeFiles(concept_lookup=concept_lookup)
        tools: list[AgentTool] = [
            GrepTool(files=files),
            GlobTool(files=files),
            ReadFileTool(files=files),
        ]
        if parts.components.graph_store is not None:
            tools.append(
                FollowLinksTool(
                    concept_lookup=concept_lookup, graph_store=parts.components.graph_store
                )
            )
        tools.extend(
            await parts.resources.optional_agent_tools.for_query(
                context.query, parameters, concept_lookup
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
