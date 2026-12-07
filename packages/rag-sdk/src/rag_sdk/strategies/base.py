from abc import abstractmethod
from datetime import UTC, datetime
from typing import ClassVar, final, override

from rag_sdk.answering.base import AnswerGenerator
from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.component import ModelBackedComponent
from rag_sdk.core.latency import recording_latency
from rag_sdk.core.schemas import JsonObject
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.schemas import RerankRequest, RerankResult
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.schemas import RetrievalRequest
from rag_sdk.strategies.answering_step import answer_with
from rag_sdk.strategies.errors import StrategyMismatchError
from rag_sdk.strategies.pipeline import PipelineColumns
from rag_sdk.strategies.run import StrategyRun
from rag_sdk.strategies.schemas import (
    RAGQuery,
    RAGResult,
    StrategyName,
    StrategyOutcome,
    StrategyRequirement,
)
from rag_sdk.tracing.base import TracingRuntime


class RAGStrategy(ModelBackedComponent):
    family: ClassVar[str] = "strategy"
    name: ClassVar[StrategyName]
    requirements: ClassVar[frozenset[StrategyRequirement]] = frozenset()
    label: ClassVar[str]
    short_label: ClassVar[str]
    description: ClassVar[str]
    pipeline: ClassVar[PipelineColumns]

    @final
    def execute(self, query: RAGQuery) -> RAGResult:
        if query.strategy != self.name:
            raise StrategyMismatchError(expected=self.name, received=query.strategy)
        run = StrategyRun(tracing=self._tracing)
        with recording_latency() as latency_recorder:
            outcome = self._execute(query, run)
        return RAGResult(
            strategy=self.name,
            query=query.query,
            knowledge_base_ids=query.knowledge_base_ids,
            index_id=query.index_id,
            answer=outcome.answer,
            chunks=outcome.chunks,
            trace=run.steps,
            token_usage=run.token_usage,
            latency_ms=run.elapsed_ms(),
            latency_breakdown=latency_recorder.breakdown(),
            model=self.model_name,
            created_at=datetime.now(UTC),
        )

    @abstractmethod
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome: ...


class RetrieveAndAnswerStrategy(RAGStrategy):
    def __init__(
        self,
        *,
        retriever: Retriever,
        answer_generator: AnswerGenerator,
        top_k: int,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._retriever = retriever
        self._answer_generator = answer_generator
        self._top_k = top_k

    @property
    @override
    def model_name(self) -> str:
        return self._answer_generator.model_name

    @override
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        retrieval = self._retriever.retrieve(
            RetrievalRequest(
                query=query.query,
                knowledge_base_ids=query.knowledge_base_ids,
                top_k=self._top_k,
                index_id=query.index_id,
                concept_filter=query.concept_filter,
            )
        )
        run.record_retrieval(retrieval)
        return answer_with(self._answer_generator, query, retrieval.chunks, run)


def _is_judged_irrelevant(chunk: RetrievedChunk) -> bool:
    return chunk.signals.evidence_verdict == "irrelevant"


class RerankAndAnswerStrategy(RAGStrategy):
    requirements: ClassVar[frozenset[StrategyRequirement]] = frozenset(
        {StrategyRequirement.RERANKER}
    )
    rerank_step_name: ClassVar[str]

    def __init__(
        self,
        *,
        retriever: Retriever,
        reranker: Reranker,
        answer_generator: AnswerGenerator,
        candidate_count: int,
        top_k: int,
        drop_irrelevant_passages: bool = False,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._retriever = retriever
        self._reranker = reranker
        self._answer_generator = answer_generator
        self._candidate_count = candidate_count
        self._top_k = top_k
        self._drop_irrelevant_passages = drop_irrelevant_passages

    @property
    @override
    def model_name(self) -> str:
        return self._answer_generator.model_name

    @override
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        retrieval = self._retriever.retrieve(
            RetrievalRequest(
                query=query.query,
                knowledge_base_ids=query.knowledge_base_ids,
                top_k=self._candidate_count,
                index_id=query.index_id,
                concept_filter=query.concept_filter,
            )
        )
        run.record_retrieval(retrieval)
        reranking = self._reranker.rerank(
            RerankRequest(query=query.query, chunks=retrieval.chunks, top_k=self._top_k)
        )
        eligible = self._eligible(reranking)
        selected = eligible[: self._top_k]
        run.record_reranking(
            self.rerank_step_name,
            reranking,
            selected,
            self._rerank_details(reranking, eligible, selected),
        )
        return answer_with(self._answer_generator, query, selected, run)

    def _eligible(self, reranking: RerankResult) -> tuple[RetrievedChunk, ...]:
        if not self._drop_irrelevant_passages:
            return reranking.candidates
        return tuple(chunk for chunk in reranking.candidates if not _is_judged_irrelevant(chunk))

    def _rerank_details(
        self,
        reranking: RerankResult,
        eligible: tuple[RetrievedChunk, ...],
        selected: tuple[RetrievedChunk, ...],
    ) -> JsonObject:
        return {}
