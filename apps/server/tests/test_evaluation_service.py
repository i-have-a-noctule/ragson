import json
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar

import pytest
from typing_extensions import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.decisions.base import DecisionModel
from rag_sdk.decisions.errors import DecisionRequestError
from rag_sdk.decisions.schemas import DecisionModelName, DecisionRequest, DecisionResult
from rag_sdk.evaluation.base import CorrectnessJudge, HallucinationDetector
from rag_sdk.evaluation.errors import CorrectnessJudgeError, HallucinationDetectorError
from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.evaluation.evaluators.decision_correctness_judge import (
    CORRECTNESS_QUESTION_ID,
    DecisionCorrectnessJudge,
)
from rag_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    CorrectnessJudgmentRequest,
    EvaluationCase,
    FlaggedSpan,
    HallucinationDetectionRequest,
)
from rag_sdk.strategies.schemas import RAGResult, TokenUsage
from rag_sdk.testing.evaluation import INVENTED_CLAIM_MARKER, FakeHallucinationDetector
from rag_server.application.evaluation.errors import UnknownEvaluationCaseError
from rag_server.application.evaluation.factory import AnswerEvaluatorFactory
from rag_server.application.evaluation.service import select_cases
from rag_server.infrastructure.app_database.errors import UnknownEvaluationDatasetError
from rag_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from rag_server.infrastructure.datasets.dataset_files import read_dataset_files
from tests.conftest import TestHarness, build_harness

SHIPPED_DATASETS_DIRECTORY = Path(__file__).resolve().parents[3] / "evaluation_datasets"
PTO_POLICY_TEXT = "Full-time employees receive 26 vacation days per year plus 2 personal days."
PTO_CASE = EvaluationCase(
    case_id="pto",
    question="How many vacation days?",
    expected_answer="26 vacation days",
    expected_source_paths=("policies/pto.md",),
)


class BrokenDetector(FakeHallucinationDetector):
    @override
    def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        raise HallucinationDetectorError("model weights missing")


class RecordingDetector(FakeHallucinationDetector):
    def __init__(self) -> None:
        super().__init__()
        self.answers: list[str] = []

    @override
    def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        self.answers.append(request.answer)
        return []


class ScriptedDecisionModel(DecisionModel):
    name: ClassVar[DecisionModelName] = DecisionModelName.LITELLM

    def __init__(self, *, probability: float | None) -> None:
        super().__init__()
        self._probability = probability
        self.requests: list[DecisionRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return "scripted-decision-model"

    @override
    def _decide(self, request: DecisionRequest) -> DecisionResult:
        self.requests.append(request)
        if self._probability is None:
            raise DecisionRequestError("decision request failed: HTTP 429")
        return DecisionResult(probabilities={CORRECTNESS_QUESTION_ID: self._probability})


def make_result(answer: str) -> RAGResult:
    return RAGResult(
        strategy="simple",
        query=PTO_CASE.question,
        knowledge_base_ids=("noctule_corp",),
        answer=answer,
        chunks=(
            RetrievedChunk(
                chunk_id="pto::0",
                knowledge_base_id="noctule_corp",
                concept_path="policies/pto.md",
                ordinal=0,
                text=PTO_POLICY_TEXT,
                content_hash="pto",
                score=1.0,
            ),
        ),
        trace=(),
        token_usage=TokenUsage(),
        latency_ms=1.0,
        model="fake-chat",
        created_at=datetime.now(UTC),
    )


def evaluator_for(
    harness: TestHarness,
    *,
    hallucination_detector: HallucinationDetector | None = None,
    correctness_judge: CorrectnessJudge | None = None,
) -> AnswerEvaluator:
    return AnswerEvaluatorFactory(
        settings=harness.settings,
        hallucination_detector=hallucination_detector or FakeHallucinationDetector(),
        tracing=harness.tracing,
    ).evaluator(embedding_model=harness.embedding_model, correctness_judge=correctness_judge)


def evaluate(
    evaluator: AnswerEvaluator, answer: str, case: EvaluationCase | None = None
) -> AnswerEvaluation:
    return evaluator.evaluate(AnswerEvaluationRequest(result=make_result(answer), case=case))


def gate_statuses(evaluation: AnswerEvaluation) -> dict[str, str]:
    return {gate.name: gate.status for gate in evaluation.gates}


def test_grounded_answer_passes_every_gate(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = evaluate(
        harness.evaluator, "Employees receive 26 vacation days [policies/pto.md]."
    )

    assert evaluation.passed
    assert set(gate_statuses(evaluation).values()) == {"passed"}
    assert evaluation.reference_free_metrics["unsupported_figure_count"] == 0.0
    assert evaluation.reference_free_metrics["hallucinated_character_fraction"] == 0.0
    assert "tool_call_count" not in evaluation.reference_free_metrics
    assert evaluation.reference_metrics == {}


def test_invented_claim_fails_figure_and_detector_gates(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = evaluate(
        harness.evaluator, f"Employees receive 30 vacation days {INVENTED_CLAIM_MARKER}."
    )

    assert not evaluation.passed
    assert gate_statuses(evaluation)["unsupported_figures"] == "failed"
    assert gate_statuses(evaluation)["hallucination_detector"] == "failed"
    assert evaluation.unsupported_figures == ("30",)
    assert evaluation.flagged_spans[0].text == INVENTED_CLAIM_MARKER


def test_detector_never_sees_citation_paths(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)
    detector = RecordingDetector()

    evaluate(
        evaluator_for(harness, hallucination_detector=detector),
        "Employees receive 26 vacation days [policies/pto.md].",
    )

    (seen_answer,) = detector.answers
    assert "policies/pto.md" not in seen_answer
    assert "26 vacation days" in seen_answer


def test_mismatch_gate_fails_confident_answers_but_not_refusals_on_weak_retrieval(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=0.999)

    confident = evaluate(harness.evaluator, "Employees receive 26 vacation days.")
    refusal = evaluate(harness.evaluator, "The passages are insufficient to answer.")

    assert gate_statuses(confident)["retrieval_answer_mismatch"] == "failed"
    assert gate_statuses(refusal)["retrieval_answer_mismatch"] == "passed"


def test_detector_failure_is_recorded_as_state_not_raised(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = evaluate(
        evaluator_for(harness, hallucination_detector=BrokenDetector()),
        "Employees receive 26 vacation days.",
    )

    assert gate_statuses(evaluation)["hallucination_detector"] == "not_evaluated"
    assert evaluation.reference_free_metrics["hallucinated_character_fraction"] is None
    assert evaluation.evaluation_errors == ("model weights missing",)
    assert evaluation.passed


def test_reference_metrics_use_the_judge_and_gold_sources(tmp_path):
    harness = build_harness(tmp_path)
    answer = "Employees receive 26 vacation days [policies/pto.md]."

    with_judge = evaluate(harness.evaluator, answer, PTO_CASE)
    without_judge = evaluate(evaluator_for(harness), answer, PTO_CASE)

    assert with_judge.reference_metrics == {
        "correctness_probability": 1.0,
        "token_recall": 1.0,
        "source_recall": 1.0,
        "mean_reciprocal_rank": 1.0,
        "normalized_discounted_cumulative_gain": 1.0,
    }
    assert harness.correctness_judge.calls == [
        CorrectnessJudgmentRequest(
            question=PTO_CASE.question, expected_answer=PTO_CASE.expected_answer, answer=answer
        )
    ]
    assert without_judge.reference_metrics["correctness_probability"] is None


def test_decision_judge_asks_one_question_and_reads_its_probability():
    decision_model = ScriptedDecisionModel(probability=0.87)
    judge = DecisionCorrectnessJudge(decision_model=decision_model)

    judgment = judge.judge(
        CorrectnessJudgmentRequest(question="Q?", expected_answer="26 days", answer="26 days")
    )

    (request,) = decision_model.requests
    assert judgment.probability_correct == 0.87
    assert request.context == {"question": "Q?", "expected_answer": "26 days", "answer": "26 days"}
    assert [question.question_id for question in request.questions] == [CORRECTNESS_QUESTION_ID]


def test_decision_judge_failures_become_metric_errors_not_crashes(tmp_path):
    harness = build_harness(tmp_path)
    failing_judge = DecisionCorrectnessJudge(decision_model=ScriptedDecisionModel(probability=None))

    with pytest.raises(CorrectnessJudgeError, match="HTTP 429"):
        failing_judge.judge(
            CorrectnessJudgmentRequest(question="Q?", expected_answer="26", answer="26")
        )
    evaluation = evaluate(
        evaluator_for(harness, correctness_judge=failing_judge),
        "Employees receive 26 vacation days.",
        PTO_CASE,
    )
    assert evaluation.reference_metrics["correctness_probability"] is None
    assert "HTTP 429" in evaluation.metric_errors["correctness_probability"]


def test_datasets_load_select_and_reject_unknown_ids(tmp_path):
    dataset_payload = {
        "dataset_id": "tiny",
        "knowledge_base_id": "demo_kb",
        "cases": [PTO_CASE.model_dump(mode="json")],
    }
    (tmp_path / "tiny.json").write_text(json.dumps(dataset_payload), encoding="utf-8")

    datasets = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").datasets
    (read_dataset,) = read_dataset_files(tmp_path)
    datasets.save(read_dataset)
    dataset = datasets.get("tiny")

    assert select_cases(dataset, None) == (PTO_CASE,)
    assert select_cases(dataset, ["pto"]) == (PTO_CASE,)
    with pytest.raises(UnknownEvaluationCaseError, match="missing"):
        select_cases(dataset, ["missing"])
    with pytest.raises(UnknownEvaluationDatasetError):
        datasets.get("absent")


def test_shipped_noctule_dataset_is_valid():
    datasets_by_id = {
        dataset.dataset_id: dataset for dataset in read_dataset_files(SHIPPED_DATASETS_DIRECTORY)
    }
    dataset = datasets_by_id["noctule_corp"]

    assert len(dataset.cases) == 27
    assert dataset.knowledge_base_id == "noctule_corp"
