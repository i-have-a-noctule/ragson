from dataclasses import replace
from typing import NoReturn, override

import pytest

from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_sdk.evaluation.errors import CustomEvaluatorError, HallucinationDetectorError
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CustomEvaluationRequest,
    CustomEvaluationResult,
    CustomEvaluatorName,
    EvaluationCase,
)
from ragson_sdk.testing.evaluation import FakeHallucinationDetector
from ragson_server.application.evaluation.custom_scoring import (
    NO_CUSTOM_SCORING,
    CustomScoring,
    CustomScoringRequest,
)
from ragson_server.application.evaluators.schemas import StoredEvaluator
from ragson_server.application.jobs.contenders import custom_scoring_for
from ragson_server.application.jobs.errors import CustomEvaluatorsNeedDecisionModelError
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
    async def _evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult:
        if request.evaluator.evaluator_id == BROKEN_EVALUATOR_ID:
            raise CustomEvaluatorError("decision request failed: timeout")
        return CustomEvaluationResult(
            evaluator_id=request.evaluator.evaluator_id, score=0.7, reason="fine"
        )

    @staticmethod
    def failing_evaluation(
        _evaluator: CustomEvaluator, _request: CustomEvaluationRequest
    ) -> CustomEvaluationResult:
        raise CustomEvaluatorError("decision request failed: timeout")


async def test_one_failed_evaluator_keeps_its_error_and_the_others_score():
    scoring = CustomScoring(
        evaluators=(stored("concise"), stored(BROKEN_EVALUATOR_ID)),
        custom_evaluator=PartlyBrokenEvaluator(),
    )

    evaluation = await scoring.scored(
        CustomScoringRequest(evaluation=EVALUATION, result=_result(100, None), case=CASE)
    )

    assert evaluation.custom_metrics == {"custom:concise": 0.7, "custom:broken": None}
    assert "timeout" in evaluation.custom_metric_errors["custom:broken"]
    assert "custom:concise" not in evaluation.custom_metric_errors


async def test_no_evaluators_leave_the_evaluation_unchanged():
    request = CustomScoringRequest(evaluation=EVALUATION, result=_result(100, None), case=CASE)

    assert await NO_CUSTOM_SCORING.scored(request) is EVALUATION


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


async def test_evaluators_without_a_decision_model_are_refused(tmp_path):
    execution = replace(await build_harness(tmp_path).batch_execution(), custom_evaluator=None)

    with pytest.raises(CustomEvaluatorsNeedDecisionModelError):
        custom_scoring_for((stored("concise"),), execution)


def run_experiment_with_concise(client) -> dict:
    client.post("/knowledge-bases/demo_kb/ingest")
    submitted = client.post(
        "/experiments",
        json=demo_experiment_request(
            evaluators=[{"source": "built_in", "evaluator_id": "concise"}]
        ),
    )
    return wait_for_experiment(client, submitted.json()["experiment_id"])


def test_a_rescore_without_a_body_keeps_the_evaluators_and_a_new_set_replaces_them(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        experiment_id = run_experiment_with_concise(client)["experiment_id"]
        client.post(f"/experiments/{experiment_id}/rescore")
        kept = wait_for_experiment(client, experiment_id)
        client.post(
            f"/experiments/{experiment_id}/rescore",
            json={"evaluators": [{"source": "built_in", "evaluator_id": "same_language"}]},
        )
        replaced = wait_for_experiment(client, experiment_id)

    assert [evaluator["evaluator_id"] for evaluator in kept["evaluators"]] == ["concise"]
    assert [evaluator["evaluator_id"] for evaluator in replaced["evaluators"]] == ["same_language"]
    assert "custom:same_language" in replaced["scorecards"][0]["metrics"]
    assert "custom:concise" not in replaced["scorecards"][0]["metrics"]


def test_a_rescore_whose_evaluator_fails_keeps_the_stored_evaluators(tmp_path, monkeypatch):
    client, _ = make_experiment_client(tmp_path)
    with client:
        experiment_id = run_experiment_with_concise(client)["experiment_id"]
        monkeypatch.setattr(
            DecisionCustomEvaluator,
            "_evaluate_answer",
            PartlyBrokenEvaluator.failing_evaluation,
        )
        client.post(
            f"/experiments/{experiment_id}/rescore",
            json={"evaluators": [{"source": "built_in", "evaluator_id": "same_language"}]},
        )
        rescored = wait_for_experiment(client, experiment_id)

    assert [evaluator["evaluator_id"] for evaluator in rescored["evaluators"]] == ["concise"]
    assert "an evaluator failed" in rescored["rescore_error"]


JUDGE_OFF = {"judge": False, "context_similarity": True, "hallucination_check": True}


def test_an_experiment_without_the_judge_is_decided_by_the_checks(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submitted = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple"), contender("hybrid_bm25")],
                evaluators=[{"source": "built_in", "evaluator_id": "concise"}],
                scoring={"judge": False},
            ),
        )
        experiment = wait_for_experiment(client, submitted.json()["experiment_id"])
        report = client.get(f"/experiments/{experiment['experiment_id']}/report").json()

    assert harness.answer_judge.calls == []
    assert experiment["scoring"] == JUDGE_OFF
    assert experiment["correctness_judge_configured"] is False
    assert experiment["judge"]["judged_answer_count"] == 0
    assert "evaluator_cost_usd" in experiment["judge"]
    assert report["scoring_rule"] == "gates"
    assert report["rivalries"]
    assert report["frontiers"]


def test_a_rescore_can_turn_the_judge_off_and_later_keeps_that_choice(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        experiment_id = run_experiment_with_concise(client)["experiment_id"]
        judge_calls_after_run = len(harness.answer_judge.calls)
        client.post(f"/experiments/{experiment_id}/rescore", json={"scoring": {"judge": False}})
        judge_off = wait_for_experiment(client, experiment_id)
        client.post(f"/experiments/{experiment_id}/rescore")
        kept = wait_for_experiment(client, experiment_id)

    assert judge_off["rescore_error"] is None
    assert judge_off["scoring"] == kept["scoring"] == JUDGE_OFF
    assert judge_off["correctness_judge_configured"] is False
    assert [evaluator["evaluator_id"] for evaluator in judge_off["evaluators"]] == ["concise"]
    assert len(harness.answer_judge.calls) == judge_calls_after_run


def test_with_the_judge_off_a_check_that_can_not_run_fails_the_rescore(tmp_path, monkeypatch):
    def unreachable(*_: object) -> NoReturn:
        raise HallucinationDetectorError("the detector is not installed")

    client, _ = make_experiment_client(tmp_path)
    with client:
        experiment = run_experiment_with_concise(client)
        monkeypatch.setattr(FakeHallucinationDetector, "_detect", unreachable)
        client.post(
            f"/experiments/{experiment['experiment_id']}/rescore",
            json={"scoring": {"judge": False}},
        )
        rescored = wait_for_experiment(client, experiment["experiment_id"])

    assert "a check failed on" in rescored["rescore_error"]
    assert "the detector is not installed" in rescored["rescore_error"]
    assert rescored["scoring"]["judge"] is True
