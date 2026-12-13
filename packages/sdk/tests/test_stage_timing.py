import asyncio
import time
from typing import override

from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency, recording_latency, start_measure_here
from ragson_sdk.reranking.schemas import PassageScoring, RerankRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.schemas import ContextSelectorName
from ragson_sdk.strategies.rag_strategies.hybrid_bm25_rerank import HybridBM25RerankRAGStrategy
from ragson_sdk.strategies.schemas import RAGQuery
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.testing.reranking import FakeReranker

RERANK_SECONDS = 0.03
SELECTION_SECONDS = 0.06
SECONDS_TO_MILLISECONDS = 1000


def passage(chunk_id: str, score: float) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="docs",
        concept_path=f"policies/{chunk_id}.md",
        ordinal=0,
        text=chunk_id,
        content_hash=chunk_id,
        score=score,
    )


class FixedRetriever(Retriever):
    name = RetrieverName.VECTOR

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        return Ranking(candidates=(passage("refund", 0.9), passage("payments", 0.8)))


class SlowReranker(FakeReranker):
    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        await asyncio.sleep(RERANK_SECONDS)
        return await super()._score(request)


class SlowSelector(ContextSelector):
    name = ContextSelectorName.MINIMUM_SCORE

    @override
    def _keeps(self, passage: RetrievedChunk) -> bool:
        time.sleep(SELECTION_SECONDS / 2)
        return True


async def test_the_rerank_step_keeps_its_own_time_and_not_the_selection_after_it():
    strategy = HybridBM25RerankRAGStrategy(
        retriever=FixedRetriever(),
        reranker=SlowReranker(),
        answer_generator=SinglePromptAnswerGenerator(language_model=FakeLanguageModel()),
        candidate_count=2,
        top_k=2,
        context_selectors=(SlowSelector(),),
    )

    result = await strategy.execute(
        RAGQuery(query="refund days", strategy="hybrid_bm25_rerank", knowledge_base_ids=("docs",))
    )

    latency_by_step = {step.step: step.latency_ms for step in result.trace}
    rerank_ms = latency_by_step["rerank.cross_encoder"]
    assert rerank_ms >= RERANK_SECONDS * SECONDS_TO_MILLISECONDS
    assert rerank_ms < SELECTION_SECONDS * SECONDS_TO_MILLISECONDS
    assert latency_by_step["select.context"] >= SELECTION_SECONDS * SECONDS_TO_MILLISECONDS


async def test_a_local_model_measures_from_when_its_thread_starts_its_work():
    work_seconds = 0.01
    queue_seconds = 0.08

    def model_work() -> None:
        start_measure_here("reranking")
        time.sleep(work_seconds)

    with recording_latency() as recorder:
        occupied = asyncio.ensure_future(
            run_blocking(BlockingPool.LOCAL_MODEL, time.sleep, queue_seconds)
        )
        await asyncio.sleep(0)
        with measure_latency("reranking"):
            await run_blocking(BlockingPool.LOCAL_MODEL, model_work)
        await occupied

    reranking_ms = recorder.breakdown()["reranking"]
    assert work_seconds * SECONDS_TO_MILLISECONDS <= reranking_ms
    assert reranking_ms < queue_seconds * SECONDS_TO_MILLISECONDS


async def test_a_restart_for_another_component_leaves_the_open_measure_alone():
    with recording_latency() as recorder, measure_latency("query_enrichment"):
        await asyncio.sleep(0.02)
        start_measure_here("query_embedding")

    assert recorder.breakdown()["query_enrichment"] >= 20
