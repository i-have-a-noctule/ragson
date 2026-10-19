import asyncio
import math
import time
from collections.abc import Sequence
from types import SimpleNamespace

from typing_extensions import override

from rag_sdk.chunks.schemas import Chunk, RetrievedChunk
from rag_sdk.integrations.litellm.reranker import LiteLLMReranker
from rag_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from rag_sdk.reranking.schemas import RerankRequest, RerankStatus
from rag_sdk.testing.embeddings import FakeEmbeddingModel
from rag_sdk.testing.vector_stores import FakeVectorStore
from rag_sdk.vector_stores.schemas import VectorMatch, VectorQueryRequest
from rag_server.application.connections.client_cache import ClientCache
from rag_server.application.execution.errors import UnreadableExecutionRecordError
from rag_server.application.execution.execution_history import load_execution
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import BatchRequest, JobStatus
from rag_server.application.jobs.service import submit_batch_job
from rag_server.infrastructure.app_database.schemas import ExecutionSummary, StoredExecution
from tests.conftest import build_harness
from tests.test_history import STARTED_AT

CHUNK = Chunk(
    chunk_id="concepts/a.md::0",
    knowledge_base_id="demo_kb",
    concept_path="concepts/a.md",
    ordinal=0,
    text="text",
    content_hash="a",
)


class RoundingVectorStore(FakeVectorStore):
    def __init__(self, cosine_similarities: Sequence[float]) -> None:
        super().__init__()
        self._cosine_similarities = cosine_similarities

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        return [
            VectorMatch(
                chunk=CHUNK.model_copy(update={"chunk_id": f"c{position}"}), cosine_similarity=value
            )
            for position, value in enumerate(self._cosine_similarities)
        ]


def test_float32_rounding_and_nan_similarities_stay_in_the_unit_interval():
    vector_store = RoundingVectorStore([1.0000001, -1.0000001, math.nan])

    chunks = vector_store.query(VectorQueryRequest(collection="any", vector=(1.0,), top_k=3))

    assert [chunk.score for chunk in chunks] == [1.0, 0.0, 0.0]


class ExplodingEmbeddingModel(FakeEmbeddingModel):
    @override
    def _embed_batch(self, texts, input_type):
        raise ValueError("unexpected bug")


async def test_unexpected_error_still_settles_the_batch_job(tmp_path):
    harness = build_harness(tmp_path, embedding_model=ExplodingEmbeddingModel())
    registry = JobRegistry()

    job = submit_batch_job(
        registry,
        BatchRequest(query="q", knowledge_base_ids=["demo_kb"], strategies=["simple"]),
        harness.batch_execution,
    )
    for _ in range(200):
        if job.finished_at is not None:
            break
        await asyncio.sleep(0.01)

    assert job.status is JobStatus.FAILED
    assert job.finished_at is not None


def test_history_saved_by_an_older_version_is_reported_unreadable(tmp_path):
    history = build_harness(tmp_path).history
    summary = ExecutionSummary(
        execution_id="legacy",
        kind="single",
        status="completed",
        question="q",
        knowledge_base_ids=("demo_kb",),
        strategies=("simple",),
        index_ids=("default",),
        run_count=1,
        scored_count=0,
        passed_count=0,
        created_at=STARTED_AT,
    )
    history.save(StoredExecution(summary=summary, payload_json='{"result": {"llm_calls": 1}}'))

    try:
        load_execution(history, "legacy")
    except UnreadableExecutionRecordError as error:
        assert error.execution_id == "legacy"
    else:
        raise AssertionError("legacy payload should be unreadable")


def test_evicted_clients_are_closed_after_the_grace_period():
    closed: list[str] = []
    cache: ClientCache[str, str] = ClientCache(
        maximum_entries=1, retire=closed.append, retirement_grace_seconds=0.01
    )
    cache.get_or_build("first", lambda: "first-client")
    cache.get_or_build("second", lambda: "second-client")
    cache.evict(lambda key: key == "second")

    deadline = time.monotonic() + 2
    while len(closed) < 2 and time.monotonic() < deadline:
        time.sleep(0.01)

    assert sorted(closed) == ["first-client", "second-client"]
    assert cache.clear() == ()


def test_unreadable_provider_rerank_response_falls_back(mocker):
    mocker.patch(
        "litellm.rerank",
        return_value=SimpleNamespace(results=[{"index": 0, "relevance_score": None}]),
    )
    reranker = LiteLLMReranker(
        call_arguments=LiteLLMCallArguments(
            model="cohere/rerank", keyword_arguments={}, secret_values=()
        ),
        display_model_name="rerank",
        max_attempts=1,
    )
    chunk = RetrievedChunk(**CHUNK.model_dump(), score=0.5)

    result = reranker.rerank(RerankRequest(query="q", chunks=(chunk,), top_k=1))

    assert result.status is RerankStatus.FALLBACK
