import asyncio
import math
from collections.abc import Sequence
from types import SimpleNamespace
from typing import override

from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.litellm.reranker import LiteLLMReranker
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.reranking.schemas import RerankRequest, RerankStatus
from ragson_sdk.testing.embeddings import FakeEmbeddingModel
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.schemas import VectorMatch, VectorQueryRequest
from ragson_server.application.jobs.schemas import JobStatus
from tests.conftest import build_harness
from tests.test_jobs_registry import experiment_execution, experiment_request, submit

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
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        return [
            VectorMatch(
                chunk=CHUNK.model_copy(update={"chunk_id": f"c{position}"}), cosine_similarity=value
            )
            for position, value in enumerate(self._cosine_similarities)
        ]


async def test_float32_rounding_and_nan_similarities_stay_in_the_unit_interval():
    vector_store = RoundingVectorStore([1.0000001, -1.0000001, math.nan])

    chunks = await vector_store.query(VectorQueryRequest(collection="any", vector=(1.0,), top_k=3))

    assert [chunk.score for chunk in chunks] == [1.0, 0.0, 0.0]


async def test_a_vector_score_is_the_cosine_similarity_with_negatives_at_zero():
    vector_store = RoundingVectorStore([0.3, -0.4, 0.8])

    chunks = await vector_store.query(VectorQueryRequest(collection="any", vector=(1.0,), top_k=3))

    assert [(chunk.chunk_id, chunk.score) for chunk in chunks] == [
        ("c2", 0.8),
        ("c0", 0.3),
        ("c1", 0.0),
    ]


class ExplodingEmbeddingModel(FakeEmbeddingModel):
    @override
    async def _embed_batch(self, texts, input_type):
        raise ValueError("unexpected bug")


async def test_unexpected_error_still_settles_and_saves_the_experiment(tmp_path):
    harness = build_harness(tmp_path, embedding_model=ExplodingEmbeddingModel())
    request = experiment_request("simple")

    experiment = submit(
        harness, request, await experiment_execution(request, await harness.batch_execution())
    )
    for _ in range(200):
        if experiment.finished_at is not None:
            break
        await asyncio.sleep(0.01)
    for _ in range(200):
        if await harness.app_database.experiments.list_summaries(1):
            break
        await asyncio.sleep(0.01)

    assert experiment.status is JobStatus.FAILED
    assert experiment.finished_at is not None
    (saved,) = await harness.app_database.experiments.list_summaries(1)
    assert saved.status == "failed"


async def test_unreadable_provider_rerank_response_falls_back(mocker):
    mocker.patch(
        "litellm.arerank",
        return_value=SimpleNamespace(results=[{"index": 0, "relevance_score": None}]),
    )
    reranker = LiteLLMReranker(
        call_arguments=LiteLLMCallArguments(
            model="cohere/rerank", keyword_arguments={}, secret_values=()
        ),
        display_model_name="rerank",
        call_attempts=CallAttempts.fixed(1),
    )
    chunk = RetrievedChunk(**CHUNK.model_dump(), score=0.5)

    result = await reranker.rerank(RerankRequest(query="q", chunks=(chunk,), top_k=1))

    assert result.status is RerankStatus.FALLBACK


async def test_provider_rerank_records_the_reported_cost(mocker):
    mocker.patch(
        "litellm.arerank",
        return_value=SimpleNamespace(
            results=[{"index": 0, "relevance_score": 0.8}],
            _hidden_params={"response_cost": 0.002},
        ),
    )
    reranker = LiteLLMReranker(
        call_arguments=LiteLLMCallArguments(
            model="cohere/rerank-v3.5", keyword_arguments={}, secret_values=()
        ),
        display_model_name="rerank",
        call_attempts=CallAttempts.fixed(1),
    )
    chunk = RetrievedChunk(**CHUNK.model_dump(), score=0.5)

    result = await reranker.rerank(RerankRequest(query="q", chunks=(chunk,), top_k=1))

    assert result.status is RerankStatus.RERANKED
    assert result.usage.cost_usd == 0.002


async def test_provider_rerank_scores_outside_the_unit_interval_fall_back_with_their_cost(mocker):
    mocker.patch(
        "litellm.arerank",
        return_value=SimpleNamespace(
            results=[{"index": 0, "relevance_score": 1.7}],
            _hidden_params={"response_cost": 0.002},
        ),
    )
    reranker = LiteLLMReranker(
        call_arguments=LiteLLMCallArguments(
            model="cohere/rerank-v3.5", keyword_arguments={}, secret_values=()
        ),
        display_model_name="rerank",
        call_attempts=CallAttempts.fixed(1),
    )
    chunk = RetrievedChunk(**CHUNK.model_dump(), score=0.5)

    result = await reranker.rerank(RerankRequest(query="q", chunks=(chunk,), top_k=1))

    assert result.status is RerankStatus.FALLBACK
    assert result.usage.cost_usd == 0.002
    assert result.chunks[0].score == 0.5
