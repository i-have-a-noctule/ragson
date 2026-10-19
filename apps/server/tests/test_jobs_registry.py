import asyncio
from dataclasses import replace
from uuid import uuid4

import pytest
from typing_extensions import override

from rag_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from rag_sdk.language_models.errors import LanguageModelRequestError
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.testing.embeddings import FakeEmbeddingModel
from rag_sdk.testing.language_models import FakeLanguageModel
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.registry import MAX_COMPLETED_JOBS, JobRegistry
from rag_server.application.jobs.schemas import BatchJob, BatchRequest, JobStatus, RunStatus
from rag_server.application.jobs.service import submit_batch_job
from tests.conftest import build_harness


class ExplodingLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelRequestError("llm down")


def make_request() -> BatchRequest:
    return BatchRequest(query="q", knowledge_base_ids=["demo_kb"], strategies=["simple"])


async def wait_for_job(job: BatchJob, timeout_seconds: float = 5.0) -> BatchJob:
    deadline = asyncio.get_running_loop().time() + timeout_seconds
    while job.finished_at is None:
        assert asyncio.get_running_loop().time() < deadline, "job did not finish"
        await asyncio.sleep(0.01)
    return job


def test_get_unknown_job_raises():
    registry = JobRegistry()

    with pytest.raises(UnknownJobError, match="job not found"):
        registry.get("missing")


async def test_submit_completes_successes_and_records_strategy_failures(tmp_path):
    harness = build_harness(tmp_path)
    execution = harness.batch_execution
    broken_execution = replace(
        execution,
        components=replace(execution.components, language_model=ExplodingLanguageModel()),
    )
    registry = JobRegistry()

    success = submit_batch_job(registry, make_request(), execution)
    failure = submit_batch_job(registry, make_request(), broken_execution)
    await wait_for_job(success)
    await wait_for_job(failure)

    assert success.status is JobStatus.COMPLETED
    assert [(run.strategy, run.index_id, run.status) for run in success.runs] == [
        ("simple", "default", RunStatus.DONE)
    ]
    assert success.runs[0].result is not None
    assert success.started_at is not None
    assert success.finished_at is not None
    assert failure.status is JobStatus.FAILED
    assert failure.runs[0].status is RunStatus.FAILED
    assert failure.runs[0].result is None
    assert "llm down" in failure.runs[0].error


def test_eviction_keeps_in_flight_jobs():
    registry = JobRegistry()
    for _ in range(MAX_COMPLETED_JOBS):
        finished_job = BatchJob(
            job_id=uuid4().hex,
            query="q",
            knowledge_base_ids=["demo_kb"],
            strategies=["simple"],
            index_ids=["default"],
            runs=[],
            status=JobStatus.COMPLETED,
        )
        registry._jobs[finished_job.job_id] = finished_job
    running_job = BatchJob(
        job_id=uuid4().hex,
        query="q",
        knowledge_base_ids=["demo_kb"],
        strategies=["simple"],
        index_ids=["default"],
        runs=[],
        status=JobStatus.RUNNING,
    )
    registry._jobs[running_job.job_id] = running_job

    registry._evict_oldest_finished_jobs()

    assert running_job.job_id in registry._jobs
    assert len(registry._jobs) == MAX_COMPLETED_JOBS
    assert registry._jobs[next(iter(registry._jobs))].status is not JobStatus.RUNNING


class CountingEmbeddingModel(FakeEmbeddingModel):
    def __init__(self) -> None:
        super().__init__()
        self.query_calls: list[str] = []

    @override
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        if input_type == "query":
            self.query_calls.extend(texts)
        return super()._embed_batch(texts, input_type)


async def test_batch_warms_up_embeddings_once_before_the_first_run(tmp_path):
    counting_embedding_model = CountingEmbeddingModel()
    harness = build_harness(tmp_path, embedding_model=counting_embedding_model)
    registry = JobRegistry()

    job = submit_batch_job(registry, make_request(), harness.batch_execution)
    await wait_for_job(job)

    assert job.embedding_warm_up_ms is not None
    assert job.embedding_warm_up_ms >= 0
    # One warm-up embedding before the runs, then the single run embeds its own query.
    assert counting_embedding_model.query_calls == ["q", "q"]
