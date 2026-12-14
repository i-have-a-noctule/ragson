from collections.abc import Sequence
from dataclasses import replace
from typing import override

from ragson_sdk.evaluation.schemas import FlaggedSpan, HallucinationDetectionRequest
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.reranking.schemas import PassageScoring, RerankRequest
from ragson_sdk.testing.evaluation import FakeHallucinationDetector
from ragson_sdk.testing.reranking import FakeReranker
from ragson_server.application.evaluation.factory import AnswerEvaluatorFactory
from ragson_server.application.jobs.schemas import ExperimentRequest, JobStatus
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_jobs_registry import TESTSET, experiment_execution, submit, wait_for_experiment


class RecordingReranker(FakeReranker):
    def __init__(self, events: list[str]) -> None:
        super().__init__()
        self._events = events

    @override
    async def warm_up(self) -> None:
        self._events.append("reranker warm-up")

    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        self._events.append("rerank")
        return await super()._score(request)


class RecordingDetector(FakeHallucinationDetector):
    def __init__(self, events: list[str]) -> None:
        super().__init__()
        self._events = events

    @override
    async def warm_up(self) -> None:
        self._events.append("detector warm-up")

    @override
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        self._events.append("detect")
        return await super()._detect(request)


async def test_local_models_load_before_the_first_case(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    request = ExperimentRequest.model_validate(
        {
            "name": "Warm-up",
            "testset_id": TESTSET.testset_id,
            "knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID,
            "contenders": [
                {"contender_id": "rerank", "strategy": "hybrid_bm25_rerank"},
                {"contender_id": "simple", "strategy": "simple"},
            ],
        }
    )
    execution = await experiment_execution(request, await harness.batch_execution())
    events: list[str] = []
    reranker = RecordingReranker(events)
    contenders = tuple(
        replace(
            contender_execution,
            components=replace(contender_execution.components, reranker=reranker),
        )
        for contender_execution in execution.contenders
    )
    evaluator = AnswerEvaluatorFactory(
        settings=harness.settings,
        hallucination_detector=RecordingDetector(events),
        tracing=harness.tracing,
    ).evaluator(embedding_model=harness.embedding_model, judge=harness.answer_judge)

    experiment = await wait_for_experiment(
        submit(harness, request, replace(execution, contenders=contenders, evaluator=evaluator))
    )

    assert experiment.status is JobStatus.COMPLETED
    assert events[:2] == ["reranker warm-up", "detector warm-up"]
    assert events.count("reranker warm-up") == 1
    assert {"rerank", "detect"} <= set(events[2:])
