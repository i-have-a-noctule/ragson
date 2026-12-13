from typing import override

import pytest

from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.decisions.schemas import DecisionRequest, DecisionResult
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.testing.decisions import FakeDecisionModel
from ragson_server.application.evaluators.errors import (
    EvaluatorTrialNeedsDecisionModelError,
    TrialAnswerMissingError,
)
from ragson_server.application.evaluators.schemas import (
    EvaluatorTrialAnswer,
    EvaluatorTrialRequest,
    EvaluatorTrialSamples,
    EvaluatorWrite,
)
from ragson_server.application.evaluators.trial import EvaluatorTrialService
from ragson_server.application.jobs.schemas import Experiment
from tests.test_experiment_reports import _case, _experiment, _run

CONCISE = EvaluatorWrite(
    name="Concise",
    instruction="Question: {{question}}\nAnswer: {{answer}}",
    pass_criterion="Short.",
    fail_criterion="Long.",
)
TRIAL_COST_USD = 0.0002


class PricedDecisionModel(FakeDecisionModel):
    @override
    async def _decide(self, request: DecisionRequest) -> DecisionResult:
        decision = await super()._decide(request)
        return decision.model_copy(update={"usage": ModelUsage(cost_usd=TRIAL_COST_USD)})


EXPERIMENT = _experiment(["a", "b"], [_case("1", [_run("a", True), _run("b", "failed")])])


def trial_service(evaluator: DecisionCustomEvaluator | None) -> EvaluatorTrialService:
    async def load_experiment(experiment_id: str) -> Experiment:
        assert experiment_id == EXPERIMENT.experiment_id
        return EXPERIMENT

    return EvaluatorTrialService(custom_evaluator=evaluator, load_experiment=load_experiment)


def priced_evaluator() -> DecisionCustomEvaluator:
    return DecisionCustomEvaluator(decision_model=PricedDecisionModel(probabilities={"trial": 0.9}))


async def test_a_trial_on_samples_scores_both_and_sums_the_cost():
    trial = await trial_service(priced_evaluator()).trial(
        EvaluatorTrialRequest(evaluator=CONCISE, target=EvaluatorTrialSamples())
    )

    assert [result.label for result in trial.results] == ["Good answer", "Bad answer"]
    assert [result.score for result in trial.results] == [0.9, 0.9]
    assert trial.cost_usd == pytest.approx(2 * TRIAL_COST_USD)


async def test_a_trial_on_a_real_answer_names_the_contender():
    trial = await trial_service(priced_evaluator()).trial(
        EvaluatorTrialRequest(
            evaluator=CONCISE,
            target=EvaluatorTrialAnswer(
                experiment_id=EXPERIMENT.experiment_id, case_id="1", contender_id="a"
            ),
        )
    )

    assert [result.label for result in trial.results] == ["a"]
    assert trial.results[0].question == "q"


async def test_a_trial_on_a_run_without_an_answer_is_refused():
    with pytest.raises(TrialAnswerMissingError):
        await trial_service(priced_evaluator()).trial(
            EvaluatorTrialRequest(
                evaluator=CONCISE,
                target=EvaluatorTrialAnswer(
                    experiment_id=EXPERIMENT.experiment_id, case_id="1", contender_id="b"
                ),
            )
        )


async def test_a_trial_needs_a_decision_model():
    with pytest.raises(EvaluatorTrialNeedsDecisionModelError):
        await trial_service(None).trial(
            EvaluatorTrialRequest(evaluator=CONCISE, target=EvaluatorTrialSamples())
        )
