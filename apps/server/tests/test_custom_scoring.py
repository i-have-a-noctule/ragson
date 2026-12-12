from dataclasses import replace
from typing import override

import pytest

from rag_sdk.evaluation.base import CustomEvaluator
from rag_sdk.evaluation.errors import CustomEvaluatorError
from rag_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CustomEvaluationRequest,
    CustomEvaluationResult,
    CustomEvaluatorName,
    EvaluationCase,
)
from rag_server.application.evaluation.custom_scoring import (
    NO_CUSTOM_SCORING,
    CustomScoring,
    CustomScoringRequest,
)
from rag_server.application.evaluators.schemas import StoredEvaluator
from rag_server.application.jobs.contenders import custom_scoring_for
from rag_server.application.jobs.errors import CustomEvaluatorsNeedDecisionModelError
from tests.conftest import build_harness
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_experiment_client,
    wait_for_experiment,
)
from tests.test_experiment_reports import _result

BROKEN_EVALUATOR_ID = "broken"
EVALUATION = AnswerEvaluation(passed=True, gates=())
CASE = EvaluationCase(case_id="1", question="q", expected_answer="x")


def stored(evaluator_id: str) -> StoredEvaluator:
    return StoredEvaluator(
        source="saved",
        evaluator_id=evaluator_id,
        name=evaluator_id.title(),
        instruction="Answer: {{answer}}",
        pass_criterion="Good.",
        fail_criterion="Bad.",
        version="0123456789ab",
    )


class PartlyBrokenEvaluator(CustomEvaluator):
    name = CustomEvaluatorName.DECISION

    @property
    @override
    def model_name(self) -> str:
        return "fake-decision"

    @override
    def _evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult:
        if request.evaluator.evaluator_id == BROKEN_EVALUATOR_ID:
            raise CustomEvaluatorError("decision request failed: timeout")
        return CustomEvaluationResult(
            evaluator_id=request.evaluator.evaluator_id, score=0.7, reason="fine"
        )


def test_one_failed_evaluator_keeps_its_error_and_the_others_score():
    scoring = CustomScoring(
        evaluators=(stored("concise"), stored(BROKEN_EVALUATOR_ID)),
        custom_evaluator=PartlyBrokenEvaluator(),
    )

    evaluation = scoring.scored(
        CustomScoringRequest(evaluation=EVALUATION, result=_result(100, None), case=CASE)
    )

    assert evaluation.custom_metrics == {"custom:concise": 0.7, "custom:broken": None}
    assert "timeout" in evaluation.custom_metric_errors["custom:broken"]
    assert "custom:concise" not in evaluation.custom_metric_errors


def test_no_evaluators_leave_the_evaluation_unchanged():
    request = CustomScoringRequest(evaluation=EVALUATION, result=_result(100, None), case=CASE)

    assert NO_CUSTOM_SCORING.scored(request) is EVALUATION


def test_an_experiment_scores_every_answer_with_its_evaluators(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submitted = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple")],
                evaluators=[{"source": "built_in", "evaluator_id": "concise"}],
            ),
        )
        experiment = wait_for_experiment(client, submitted.json()["experiment_id"])
        twice = client.post(
            "/experiments",
            json=demo_experiment_request(
                evaluators=[{"source": "built_in", "evaluator_id": "concise"}] * 2
            ),
        )
        unknown = client.post(
            "/experiments",
            json=demo_experiment_request(
                evaluators=[{"source": "saved", "evaluator_id": "evl_missing"}]
            ),
        )

    assert [evaluator["evaluator_id"] for evaluator in experiment["evaluators"]] == ["concise"]
    assert all(
        "custom:concise" in scorecard["metrics"] for scorecard in experiment["scorecards"]
    ), experiment["scorecards"]
    assert twice.status_code == 422
    assert unknown.status_code == 422


def test_evaluators_without_a_decision_model_are_refused(tmp_path):
    execution = replace(build_harness(tmp_path).batch_execution, custom_evaluator=None)

    with pytest.raises(CustomEvaluatorsNeedDecisionModelError):
        custom_scoring_for((stored("concise"),), execution)
