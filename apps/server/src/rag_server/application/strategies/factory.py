from pathlib import Path
from typing import assert_never

from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.knowledge.concept_lookup import ConceptLookup
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.lexical_index import LexicalIndexCache
from rag_sdk.retrieval.retrievers.bm25 import BM25Retriever
from rag_sdk.retrieval.retrievers.graph import GraphRetriever
from rag_sdk.retrieval.retrievers.hybrid import HybridRetriever
from rag_sdk.retrieval.retrievers.query_expansion import QueryExpansionRetriever
from rag_sdk.retrieval.retrievers.vector import VectorRetriever
from rag_sdk.retrieval.schemas import BM25Config, HybridRetrievalConfig
from rag_sdk.strategies.agent_tools.base import AgentTool
from rag_sdk.strategies.agent_tools.follow_links import FollowLinksTool
from rag_sdk.strategies.agent_tools.read_concept import ReadConceptTool
from rag_sdk.strategies.agent_tools.search import SearchTool
from rag_sdk.strategies.answer_generator import AnswerGenerator
from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.catalog import (
    REQUIREMENT_UNAVAILABLE_REASONS,
    STRATEGY_CLASSES,
    unavailable_reason,
)
from rag_sdk.strategies.errors import StrategyUnavailableError, UnknownStrategyError
from rag_sdk.strategies.rag_strategies.agentic import AgenticRAGStrategy
from rag_sdk.strategies.rag_strategies.evidence_judge import EvidenceJudgeRAGStrategy
from rag_sdk.strategies.rag_strategies.hybrid_bm25 import HybridBM25RAGStrategy
from rag_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from rag_sdk.strategies.rag_strategies.knowledge_graph import KnowledgeGraphRAGStrategy
from rag_sdk.strategies.rag_strategies.multi_query import MultiQueryRAGStrategy
from rag_sdk.strategies.rag_strategies.simple import SimpleRAGStrategy
from rag_sdk.strategies.schemas import (
    AgenticParameters,
    EvidenceJudgeParameters,
    HybridBM25Parameters,
    HybridBM25RerankParameters,
    HybridRetrievalParameters,
    KnowledgeGraphParameters,
    MultiQueryParameters,
    RAGQuery,
    SimpleParameters,
    StrategyParameters,
    StrategyRequirement,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_server.application.strategies.errors import StrategyParametersMismatchError
from rag_server.application.strategies.optional_agent_tools import OptionalAgentTools
from rag_server.application.strategies.schemas import StrategyComponents


def _parameters_as[P: StrategyParameters](query: RAGQuery, parameters_model: type[P]) -> P:
    parameters = query.parameters.parameters_of(query.strategy)
    if not isinstance(parameters, parameters_model):
        raise StrategyParametersMismatchError(
            strategy=query.strategy, received=type(parameters).__name__
        )
    return parameters


class StrategyFactory:
    def __init__(
        self,
        *,
        lexical_index_cache: LexicalIndexCache,
        knowledge_base_loader: KnowledgeBaseLoader,
        knowledge_bases_directory: Path,
        optional_agent_tools: OptionalAgentTools,
        tracing: TracingRuntime,
    ) -> None:
        self._lexical_index_cache = lexical_index_cache
        self._knowledge_base_loader = knowledge_base_loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._optional_agent_tools = optional_agent_tools
        self._tracing = tracing

    def build(self, query: RAGQuery, components: StrategyComponents) -> RAGStrategy:
        strategy_class = STRATEGY_CLASSES.get(query.strategy)
        if strategy_class is None:
            raise UnknownStrategyError(strategy=query.strategy)
        reason = unavailable_reason(
            query.strategy, satisfied_requirements=components.satisfied_requirements
        )
        if reason is not None:
            raise StrategyUnavailableError(strategy=query.strategy, reason=reason)
        match query.strategy:
            case "simple":
                return self._simple_strategy(components, _parameters_as(query, SimpleParameters))
            case "hybrid_bm25":
                return self._hybrid_bm25_strategy(
                    components, _parameters_as(query, HybridBM25Parameters)
                )
            case "hybrid_bm25_rerank":
                return self._hybrid_bm25_rerank_strategy(
                    components, _parameters_as(query, HybridBM25RerankParameters)
                )
            case "evidence_judge":
                return self._evidence_judge_strategy(
                    components, _parameters_as(query, EvidenceJudgeParameters)
                )
            case "knowledge_graph":
                return self._knowledge_graph_strategy(
                    components, _parameters_as(query, KnowledgeGraphParameters)
                )
            case "multi_query":
                return self._multi_query_strategy(
                    components, _parameters_as(query, MultiQueryParameters)
                )
            case "agentic":
                return self._agentic_strategy(
                    query, components, _parameters_as(query, AgenticParameters)
                )
            case _:
                assert_never(query.strategy)

    def _simple_strategy(
        self, components: StrategyComponents, parameters: SimpleParameters
    ) -> RAGStrategy:
        return SimpleRAGStrategy(
            retriever=self._vector_retriever(components),
            answer_generator=self._answer_generator(components),
            top_k=parameters.top_k,
            tracing=self._tracing,
        )

    def _hybrid_bm25_strategy(
        self, components: StrategyComponents, parameters: HybridBM25Parameters
    ) -> RAGStrategy:
        return HybridBM25RAGStrategy(
            retriever=self._hybrid_retriever(
                components, parameters, parameters.retriever_candidate_count
            ),
            answer_generator=self._answer_generator(components),
            top_k=parameters.top_k,
            tracing=self._tracing,
        )

    def _hybrid_bm25_rerank_strategy(
        self, components: StrategyComponents, parameters: HybridBM25RerankParameters
    ) -> RAGStrategy:
        return HybridBM25RerankRAGStrategy(
            retriever=self._hybrid_retriever(
                components, parameters, parameters.rerank_candidate_count
            ),
            reranker=components.reranker,
            answer_generator=self._answer_generator(components),
            candidate_count=parameters.rerank_candidate_count,
            top_k=parameters.top_k,
            tracing=self._tracing,
        )

    def _evidence_judge_strategy(
        self, components: StrategyComponents, parameters: EvidenceJudgeParameters
    ) -> RAGStrategy:
        return EvidenceJudgeRAGStrategy(
            retriever=self._hybrid_retriever(
                components, parameters, parameters.judge_candidate_count
            ),
            reranker=components.evidence_judge_reranker,
            answer_generator=self._answer_generator(components),
            candidate_count=parameters.judge_candidate_count,
            top_k=parameters.top_k,
            drop_irrelevant_passages=parameters.drop_irrelevant_passages,
            tracing=self._tracing,
        )

    def _knowledge_graph_strategy(
        self, components: StrategyComponents, parameters: KnowledgeGraphParameters
    ) -> RAGStrategy:
        return KnowledgeGraphRAGStrategy(
            retriever=self._graph_retriever(components, parameters),
            answer_generator=self._answer_generator(components),
            top_k=parameters.top_k,
            tracing=self._tracing,
        )

    def _multi_query_strategy(
        self, components: StrategyComponents, parameters: MultiQueryParameters
    ) -> RAGStrategy:
        return MultiQueryRAGStrategy(
            retriever=QueryExpansionRetriever(
                language_model=components.language_model,
                base_retriever=self._vector_retriever(components),
                config=parameters.query_expansion_config,
                tracing=self._tracing,
            ),
            answer_generator=self._answer_generator(components),
            top_k=parameters.top_k,
            tracing=self._tracing,
        )

    def _agentic_strategy(
        self, query: RAGQuery, components: StrategyComponents, parameters: AgenticParameters
    ) -> RAGStrategy:
        concept_lookup = ConceptLookup(
            loader=self._knowledge_base_loader,
            knowledge_bases_directory=self._knowledge_bases_directory,
        )
        tools: list[AgentTool] = [
            SearchTool(
                search_retriever=self._hybrid_retriever(
                    components, parameters=None, candidate_count=None
                ),
                search_result_count=parameters.search_result_count,
            ),
            ReadConceptTool(concept_lookup=concept_lookup),
        ]
        if components.graph_store is not None:
            tools.append(
                FollowLinksTool(concept_lookup=concept_lookup, graph_store=components.graph_store)
            )
        tools.extend(self._optional_agent_tools.for_query(query, components, parameters))
        return AgenticRAGStrategy(
            language_model=components.language_model,
            tools=tools,
            parameters=parameters,
            tracing=self._tracing,
        )

    def _answer_generator(self, components: StrategyComponents) -> AnswerGenerator:
        return AnswerGenerator(language_model=components.language_model)

    def _collection_namer(self, components: StrategyComponents) -> CollectionNamer:
        return CollectionNamer(embedding_model_name=components.embedding_model.model_name)

    def _vector_retriever(self, components: StrategyComponents) -> VectorRetriever:
        return VectorRetriever(
            embedding_model=components.embedding_model,
            vector_store=components.vector_store,
            tracing=self._tracing,
        )

    def _hybrid_retriever(
        self,
        components: StrategyComponents,
        parameters: HybridRetrievalParameters | None,
        candidate_count: int | None,
    ) -> HybridRetriever:
        lexical_retriever = BM25Retriever(
            vector_store=components.vector_store,
            collection_namer=self._collection_namer(components),
            lexical_index_cache=self._lexical_index_cache,
            config=parameters.bm25_config if parameters else BM25Config(),
            tracing=self._tracing,
        )
        component_retrievers: tuple[Retriever, ...] = (
            self._vector_retriever(components),
            lexical_retriever,
        )
        config = (
            HybridRetrievalConfig(
                rank_fusion_smoothing_constant=parameters.rank_fusion_smoothing_constant,
                candidate_count_per_retriever=candidate_count,
            )
            if parameters
            else HybridRetrievalConfig()
        )
        return HybridRetriever(
            retrievers=component_retrievers, config=config, tracing=self._tracing
        )

    def _graph_retriever(
        self, components: StrategyComponents, parameters: KnowledgeGraphParameters
    ) -> GraphRetriever:
        if components.graph_store is None:
            raise StrategyUnavailableError(
                strategy="knowledge_graph",
                reason=REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.GRAPH_STORE],
            )
        return GraphRetriever(
            seed_retriever=self._vector_retriever(components),
            vector_store=components.vector_store,
            graph_store=components.graph_store,
            collection_namer=self._collection_namer(components),
            config=parameters.graph_config,
            tracing=self._tracing,
        )
