from abc import abstractmethod
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial
from time import perf_counter
from typing import ClassVar, Protocol, final, override

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.latency import elapsed_milliseconds_since, recording_latency
from ragson_sdk.core.prompt_versions import recording_prompt_versions
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.query_enrichment.schemas import ENRICHMENT_ORDER, EnrichmentTechnique
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.schemas import RerankRequest, RerankResult
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import RetrievalRequest, RetrievalResult
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.diversity import PassageDiversifier
from ragson_sdk.strategies.agent_tools.search_filters import search_scope
from ragson_sdk.strategies.agent_tools.summaries import RANKED_TOOL_SUMMARIES
from ragson_sdk.strategies.errors import StrategyMismatchError
from ragson_sdk.strategies.pipeline import PipelineColumns
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import (
    AgentToolSummary,
    ContextSelection,
    RAGQuery,
    RAGResult,
    StrategyName,
    StrategyOutcome,
    StrategyRequirement,
)
from ragson_sdk.strategies.search_tool_answering import SearchToolAnswering, answer_with_search_tool
from ragson_sdk.strategies.selection_step import record_selection, select_context
from ragson_sdk.strategies.table_answering import TableAnswering, answer_from_passages
from ragson_sdk.tracing.base import TracingRuntime


class RAGStrategy(ModelBackedComponent):
    family: ClassVar[str] = "strategy"
    name: ClassVar[StrategyName]
    requirements: ClassVar[frozenset[StrategyRequirement]] = frozenset()
    supported_enrichments: ClassVar[frozenset[EnrichmentTechnique]] = frozenset(ENRICHMENT_ORDER)
    label: ClassVar[str]
    short_label: ClassVar[str]
    description: ClassVar[str]
    pipeline: ClassVar[PipelineColumns]
    uses_index: ClassVar[bool] = True
    agent_tools: ClassVar[tuple[AgentToolSummary, ...]] = ()

    @final
    async def execute(self, query: RAGQuery) -> RAGResult:
        if query.strategy != self.name:
            raise StrategyMismatchError(expected=self.name, received=query.strategy)
        run = StrategyRun(tracing=self._tracing)
        with recording_latency() as latency_recorder, recording_prompt_versions() as prompts:
            outcome = await self._execute(query, run)
        return RAGResult(
            strategy=self.name,
            query=query.query,
            knowledge_base_ids=query.knowledge_base_ids,
            index_id=query.index_id,
            answer=outcome.answer,
            chunks=tuple(_without_parent(chunk) for chunk in outcome.chunks),
            tool_reads=outcome.tool_reads,
            trace=run.steps,
            token_usage=run.token_usage,
            latency_ms=run.elapsed_ms(),
            latency_breakdown=latency_recorder.breakdown(),
            model=self.model_name,
            prompt_versions=prompts.versions(),
            enrichment=run.enrichment,
            created_at=datetime.now(UTC),
            audit=run.audit_for(query.query),
            refused=outcome.refused,
            fallbacks=run.fallbacks,
        )

    @abstractmethod
    async def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome: ...


class RetrieveAndAnswerStrategy(RAGStrategy):
    agent_tools = RANKED_TOOL_SUMMARIES

    def __init__(
        self,
        *,
        retriever: Retriever,
        answer_generator: AnswerGenerator,
        top_k: int,
        passage_pool: int | None = None,
        context_selectors: Sequence[ContextSelector] = (),
        diversifier: PassageDiversifier | None = None,
        search_tool: SearchToolAnswering | None = None,
        tables: TableAnswering | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._retriever = retriever
        self._answer_generator = answer_generator
        self._top_k = top_k
        # Matches that share a parent collapse into one, so such an index retrieves more than top_k.
        self._passage_pool = top_k if passage_pool is None else passage_pool
        self._context_selectors = tuple(context_selectors)
        self._diversifier = diversifier
        self._search_tool = search_tool
        self._tables = tables

    @property
    @override
    def model_name(self) -> str:
        return self._answer_generator.model_name

    @override
    async def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        return await _delivered_answer(
            self._search_tool,
            self._tables,
            self._answer_generator,
            query,
            self._passages_for,
            run,
        )

    async def _passages_for(
        self,
        search_text: str,
        requested_filter: ConceptFilter | None,
        *,
        query: RAGQuery,
        run: StrategyRun,
    ) -> tuple[RetrievedChunk, ...]:
        retrieval = await _retrieved(
            self._retriever, search_text, requested_filter, query=query, top_k=self._passage_pool
        )
        run.record_retrieval(retrieval)
        selection = await select_context(
            self._context_selectors, retrieval.chunks, self._top_k, self._diversifier
        )
        record_selection(run, selection)
        return selection.passages


class RerankAndAnswerStrategy(RAGStrategy):
    requirements: ClassVar[frozenset[StrategyRequirement]] = frozenset(
        {StrategyRequirement.RERANKER}
    )
    agent_tools = RANKED_TOOL_SUMMARIES

    def __init__(
        self,
        *,
        retriever: Retriever,
        reranker: Reranker,
        answer_generator: AnswerGenerator,
        candidate_count: int,
        top_k: int,
        context_selectors: Sequence[ContextSelector] = (),
        diversifier: PassageDiversifier | None = None,
        rerank_temperature: float | None = None,
        search_tool: SearchToolAnswering | None = None,
        tables: TableAnswering | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._retriever = retriever
        self._reranker = reranker
        self._rerank_temperature = rerank_temperature
        self._answer_generator = answer_generator
        self._candidate_count = candidate_count
        self._top_k = top_k
        self._context_selectors = tuple(context_selectors)
        self._diversifier = diversifier
        self._search_tool = search_tool
        self._tables = tables

    @property
    @override
    def model_name(self) -> str:
        return self._answer_generator.model_name

    @override
    async def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        return await _delivered_answer(
            self._search_tool,
            self._tables,
            self._answer_generator,
            query,
            self._passages_for,
            run,
        )

    async def _passages_for(
        self,
        search_text: str,
        requested_filter: ConceptFilter | None,
        *,
        query: RAGQuery,
        run: StrategyRun,
    ) -> tuple[RetrievedChunk, ...]:
        retrieval = await _retrieved(
            self._retriever,
            search_text,
            requested_filter,
            query=query,
            top_k=self._candidate_count,
        )
        run.record_retrieval(retrieval)
        rerank_started = perf_counter()
        reranking = await self._reranker.rerank(
            RerankRequest(
                query=search_text,
                chunks=retrieval.chunks,
                top_k=self._top_k,
                temperature=self._rerank_temperature,
            )
        )
        rerank_latency_ms = elapsed_milliseconds_since(rerank_started)
        selection = await select_context(
            self._context_selectors, reranking.candidates, self._top_k, self._diversifier
        )
        run.record_reranking(
            f"rerank.{reranking.reranker}",
            reranking,
            selection.passages,
            self._rerank_details(reranking, selection),
            latency_ms=rerank_latency_ms,
        )
        record_selection(run, selection)
        return selection.passages

    def _rerank_details(self, reranking: RerankResult, selection: ContextSelection) -> JsonObject:
        return {}


def _without_parent(chunk: RetrievedChunk) -> RetrievedChunk:
    """The text already is the parent, so a stored answer keeps it once."""
    return chunk if chunk.parent is None else chunk.model_copy(update={"parent": None})


class _PassagesFor(Protocol):
    async def __call__(
        self,
        search_text: str,
        requested_filter: ConceptFilter | None,
        *,
        query: RAGQuery,
        run: StrategyRun,
    ) -> tuple[RetrievedChunk, ...]: ...


async def _delivered_answer(
    search_tool: SearchToolAnswering | None,
    tables: TableAnswering | None,
    answer_generator: AnswerGenerator,
    query: RAGQuery,
    passages_for: _PassagesFor,
    run: StrategyRun,
) -> StrategyOutcome:
    """Inject mode retrieves once for the question; tool mode lets the answer model search."""
    if search_tool is not None:
        search = partial(passages_for, query=query, run=run)
        return await answer_with_search_tool(search_tool, tables, query, search, run)
    passages = await passages_for(query.query, None, query=query, run=run)
    return await answer_from_passages(tables, answer_generator, query, passages, run)


async def _retrieved(
    retriever: Retriever,
    search_text: str,
    requested_filter: ConceptFilter | None,
    *,
    query: RAGQuery,
    top_k: int,
) -> RetrievalResult:
    scope = search_scope(requested_filter, query.concept_filter)
    if scope.matches_nothing:
        return RetrievalResult(
            retriever=retriever.name, top_k=top_k, chunks=(), candidates=(), latency_ms=0.0
        )
    return await retriever.retrieve(
        RetrievalRequest(
            query=search_text,
            knowledge_base_ids=query.knowledge_base_ids,
            top_k=top_k,
            index_id=query.index_id,
            concept_filter=scope.concept_filter,
        )
    )
