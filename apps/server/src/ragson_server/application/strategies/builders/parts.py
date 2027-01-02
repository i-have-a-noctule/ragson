from dataclasses import dataclass

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.answering.factory import build_answer_generator
from ragson_sdk.chunking.schemas import matches_per_passage
from ragson_sdk.chunks.schemas import KnowledgeBaseVocabulary
from ragson_sdk.entity_graphs.graph_cache import EntityGraphCache
from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.factory import build_rank_fusion
from ragson_sdk.fusion.schemas import RankFusionConfig
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.fact_filter import FactFilter
from ragson_sdk.retrieval.retrievers.bm25 import BM25Retriever
from ragson_sdk.retrieval.retrievers.enriched import EnrichedRetriever
from ragson_sdk.retrieval.retrievers.entity_graph import EntityGraphRetriever
from ragson_sdk.retrieval.retrievers.graph import GraphRetriever
from ragson_sdk.retrieval.retrievers.hybrid import HybridRetriever
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import HybridRetrievalConfig
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.diversity import PassageDiversifier
from ragson_sdk.selection.selectors.judged_relevance import JudgedRelevanceContextSelector
from ragson_sdk.selection.selectors.minimum_score import MinimumScoreContextSelector
from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.schemas import (
    ContextDeliveryName,
    EntityGraphParameters,
    HybridRetrievalParameters,
    KnowledgeGraphParameters,
    RAGQuery,
    RankedRetrievalParameters,
    StrategyRequirement,
)
from ragson_sdk.strategies.search_tool_answering import SearchToolAnswering
from ragson_sdk.strategies.table_answering import TableAnswering
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_server.application.knowledge_bases.vocabulary import KnowledgeBaseVocabularies
from ragson_server.application.providers.model_listing import cannot_call_tools
from ragson_server.application.strategies.optional_agent_tools import OptionalAgentTools
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.strategies.unavailable_reasons import (
    REQUIREMENT_UNAVAILABLE_REASONS,
)

MAXIMUM_PASSAGE_POOL = 100
# What the diversifier and the minimum score choose from, for each passage kept.
SELECTION_POOL_FACTOR = 4


@dataclass(frozen=True, slots=True)
class StrategyResources:
    # Shared by every run: a knowledge base is parsed again only after one of its files changed.
    concept_lookup: ConceptLookup
    optional_agent_tools: OptionalAgentTools
    vocabularies: KnowledgeBaseVocabularies
    entity_graph_cache: EntityGraphCache
    tracing: TracingRuntime


class StrategyParts:
    def __init__(
        self,
        *,
        components: StrategyComponents,
        resources: StrategyResources,
        enrichment: QueryEnrichmentChain | None = None,
        available_root_folders: tuple[str, ...] = (),
        approach_text: str = "",
    ) -> None:
        self.components = components
        self.resources = resources
        self.tracing = resources.tracing
        self.enrichment = enrichment
        self.available_root_folders = available_root_folders
        self.approach_text = approach_text

    def enriched(
        self,
        retriever: Retriever,
        *,
        parameters: RankedRetrievalParameters,
        fusion: RankFusionConfig,
    ) -> Retriever:
        """The retriever itself when every technique is off or the answer model searches with it.

        Else it searches the enriched plan and fuses the lists of its queries with `fusion`. A
        search tool searches the keywords of the answer model, so enriching each call would pay
        the enrichment once per search.
        """
        answers_with_search_tool = parameters.context_delivery is ContextDeliveryName.SEARCH_TOOL
        if self.enrichment is None or answers_with_search_tool:
            return retriever
        return EnrichedRetriever(
            enrichment=self.enrichment,
            base_retriever=retriever,
            rank_fusion=self.rank_fusion(fusion),
            available_root_folders=self.available_root_folders,
            tracing=self.tracing,
        )

    def answer_generator(self, parameters: RankedRetrievalParameters) -> AnswerGenerator:
        return build_answer_generator(
            parameters.answer_generator,
            language_model=self.components.language_model,
            temperature=parameters.answer_temperature,
            approach_text=self.approach_text,
            tracing=self.tracing,
        )

    async def search_tool(
        self, parameters: RankedRetrievalParameters, knowledge_base_ids: tuple[str, ...]
    ) -> SearchToolAnswering | None:
        """The search tool of the answer model in tool mode; None when the passages are injected."""
        if parameters.context_delivery is not ContextDeliveryName.SEARCH_TOOL:
            return None
        return SearchToolAnswering(
            language_model=self.components.language_model,
            vocabulary=await self.vocabulary(knowledge_base_ids),
            max_searches=parameters.max_searches,
            passage_budget=parameters.top_k,
            temperature=parameters.answer_temperature,
            approach_text=self.approach_text,
        )

    async def tables(
        self, parameters: RankedRetrievalParameters, query: RAGQuery
    ) -> TableAnswering | None:
        """None when no table can be queried, or when the model is known to have no tools."""
        if cannot_call_tools(self.components.provenance):
            return None
        optional_tools = self.resources.optional_agent_tools
        table_ids = await optional_tools.queryable_table_ids(query, self.resources.concept_lookup)
        if not table_ids:
            return None
        return TableAnswering(
            language_model=self.components.language_model,
            table_store=optional_tools.table_store,
            concept_lookup=self.resources.concept_lookup,
            table_ids=table_ids,
            max_queries=parameters.max_table_queries,
            temperature=parameters.answer_temperature,
            approach_text=self.approach_text,
        )

    async def vocabulary(self, knowledge_base_ids: tuple[str, ...]) -> KnowledgeBaseVocabulary:
        return await self.resources.vocabularies.vocabulary(knowledge_base_ids)

    def vector_retriever(self, parameters: RankedRetrievalParameters) -> VectorRetriever:
        return VectorRetriever(
            embedding_model=self.components.embedding_model,
            vector_store=self.components.vector_store,
            rescores_quantized=parameters.rescore_quantized,
            tracing=self.tracing,
        )

    def hybrid_retriever(
        self,
        *,
        parameters: HybridRetrievalParameters,
        candidate_count: int,
    ) -> HybridRetriever:
        lexical_retriever = BM25Retriever(
            lexical_store=self.components.lexical_store,
            collection_namer=self._collection_namer(),
            column_weights=parameters.lexical_column_weights,
            tracing=self.tracing,
        )
        component_retrievers: tuple[Retriever, ...] = (
            self.vector_retriever(parameters),
            lexical_retriever,
        )
        return HybridRetriever(
            retrievers=component_retrievers,
            rank_fusion=self.rank_fusion(parameters.rank_fusion_config),
            config=HybridRetrievalConfig(
                candidate_counts_per_retriever=(
                    parameters.vector_candidate_count or candidate_count,
                    parameters.lexical_candidate_count or candidate_count,
                ),
                retriever_weights=parameters.fusion_weights,
            ),
            tracing=self.tracing,
        )

    def rank_fusion(self, config: RankFusionConfig) -> RankFusion:
        return build_rank_fusion(config, tracing=self.tracing)

    def graph_retriever(self, parameters: KnowledgeGraphParameters) -> GraphRetriever:
        if self.components.graph_store is None:
            raise StrategyUnavailableError(
                strategy="knowledge_graph",
                reason=REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.GRAPH_STORE],
            )
        return GraphRetriever(
            seed_retriever=self.vector_retriever(parameters),
            vector_store=self.components.vector_store,
            graph_store=self.components.graph_store,
            collection_namer=self._collection_namer(),
            config=parameters.graph_config,
            tracing=self.tracing,
        )

    def entity_graph_retriever(self, parameters: EntityGraphParameters) -> EntityGraphRetriever:
        if self.components.graph_store is None:
            raise StrategyUnavailableError(
                strategy="entity_graph",
                reason=REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.GRAPH_STORE],
            )
        return EntityGraphRetriever(
            embedding_model=self.components.embedding_model,
            vector_store=self.components.vector_store,
            graph_store=self.components.graph_store,
            graph_cache=self.resources.entity_graph_cache,
            collection_namer=self._collection_namer(),
            # The filter reads the question before the search, as the enrichment does.
            fact_filter=(
                FactFilter(
                    language_model=self.components.enrichment_language_model, tracing=self.tracing
                )
                if parameters.fact_filter
                else None
            ),
            config=parameters.graph_config,
            tracing=self.tracing,
        )

    def context_selectors(
        self, parameters: RankedRetrievalParameters, *, drops_judged_irrelevant: bool = False
    ) -> tuple[ContextSelector, ...]:
        judged_relevance_selectors: tuple[ContextSelector, ...] = (
            (JudgedRelevanceContextSelector(tracing=self.tracing),)
            if drops_judged_irrelevant
            else ()
        )
        has_minimum_score = parameters.minimum_passage_score > 0
        minimum_score_selectors: tuple[ContextSelector, ...] = (
            (
                MinimumScoreContextSelector(
                    config=parameters.minimum_score_config, tracing=self.tracing
                ),
            )
            if has_minimum_score
            else ()
        )
        return (*judged_relevance_selectors, *minimum_score_selectors)

    async def passage_pool(self, parameters: RankedRetrievalParameters, query: RAGQuery) -> int:
        """The passages to retrieve for an architecture whose search has no candidate count."""
        selects_from_a_pool = (
            parameters.passage_diversity > 0 or parameters.minimum_passage_score > 0
        )
        selection_factor = SELECTION_POOL_FACTOR if selects_from_a_pool else 1
        pool_factor = max(selection_factor, await self._matches_per_passage(query))
        return min(MAXIMUM_PASSAGE_POOL, parameters.top_k * pool_factor)

    def diversifier(
        self, parameters: RankedRetrievalParameters, query: RAGQuery
    ) -> PassageDiversifier | None:
        if parameters.passage_diversity == 0:
            return None
        return PassageDiversifier(
            vector_store=self.components.vector_store,
            collection_namer=self._collection_namer(),
            index_id=query.index_id,
            diversity=parameters.passage_diversity,
        )

    async def _matches_per_passage(self, query: RAGQuery) -> int:
        namer = self._collection_namer()
        manifests = [
            await self.components.vector_store.read_manifest(
                namer.collection_for(knowledge_base_id, query.index_id)
            )
            for knowledge_base_id in query.knowledge_base_ids
        ]
        return max(
            (matches_per_passage(manifest.chunking) for manifest in manifests if manifest),
            default=1,
        )

    def _collection_namer(self) -> CollectionNamer:
        return CollectionNamer(
            embedding_model_name=self.components.embedding_model.model_name,
            vector_store_connection_id=self.components.vector_store_connection_id,
        )
