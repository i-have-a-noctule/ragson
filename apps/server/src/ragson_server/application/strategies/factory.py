from pathlib import Path

from ragson_sdk.entity_graphs.graph_cache import EntityGraphCache
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.errors import UnknownStrategyError
from ragson_sdk.strategies.schemas import RAGQuery
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.knowledge_bases.vocabulary import KnowledgeBaseVocabularies
from ragson_server.application.strategies.availability import ensure_strategy_available
from ragson_server.application.strategies.builders.base import StrategyBuildContext
from ragson_server.application.strategies.builders.parts import StrategyParts, StrategyResources
from ragson_server.application.strategies.builders.registry import STRATEGY_BUILDERS
from ragson_server.application.strategies.optional_agent_tools import OptionalAgentTools
from ragson_server.application.strategies.query_enrichment import (
    query_enrichment_chain,
    routing_targets,
)
from ragson_server.application.strategies.schemas import StrategyComponents


class StrategyFactory:
    def __init__(
        self,
        *,
        knowledge_base_loader: KnowledgeBaseLoader,
        knowledge_bases_directory: Path,
        optional_agent_tools: OptionalAgentTools,
        tracing: TracingRuntime,
    ) -> None:
        self._knowledge_bases_directory = knowledge_bases_directory
        self._resources = StrategyResources(
            concept_lookup=ConceptLookup(
                loader=knowledge_base_loader, knowledge_bases_directory=knowledge_bases_directory
            ),
            optional_agent_tools=optional_agent_tools,
            vocabularies=KnowledgeBaseVocabularies(
                loader=knowledge_base_loader, knowledge_bases_directory=knowledge_bases_directory
            ),
            entity_graph_cache=EntityGraphCache(),
            tracing=tracing,
        )

    @property
    def vocabularies(self) -> KnowledgeBaseVocabularies:
        """Shared with the runs, so the vocabulary of a knowledge base is read once per change."""
        return self._resources.vocabularies

    async def build(self, query: RAGQuery, components: StrategyComponents) -> RAGStrategy:
        builder = STRATEGY_BUILDERS.get(query.strategy)
        if builder is None:
            raise UnknownStrategyError(strategy=query.strategy)
        ensure_strategy_available(
            query.strategy, query.parameters.parameters_of(query.strategy), components
        )
        parts = StrategyParts(
            components=components,
            resources=self._resources,
            enrichment=query_enrichment_chain(query, components, self._resources.tracing),
            available_root_folders=routing_targets(query, self._knowledge_bases_directory),
            approach_text=query.answer_approach.text if query.answer_approach else "",
        )
        return await builder.build(StrategyBuildContext(query=query, parts=parts))
