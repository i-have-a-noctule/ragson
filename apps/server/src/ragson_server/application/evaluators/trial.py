from dataclasses import dataclass
from typing import Final, Protocol

from ragson_sdk.core.schemas import summed_usage
from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_sdk.evaluation.built_in_evaluators import EVALUATOR_SAMPLES
from ragson_sdk.evaluation.evaluator_prompts import answer_variables
from ragson_sdk.evaluation.schemas import (
    CustomEvaluationRequest,
    CustomEvaluationResult,
    CustomEvaluatorDefinition,
    EvaluatorVariables,
)
from ragson_server.application.evaluators.errors import (
    EvaluatorTrialNeedsDecisionModelError,
    TrialAnswerMissingError,
)
from ragson_server.application.evaluators.schemas import (
    EvaluatorTrial,
    EvaluatorTrialAnswer,
    EvaluatorTrialRequest,
    EvaluatorTrialResult,
    EvaluatorTrialSamples,
    EvaluatorWrite,
)
from ragson_server.application.jobs.audit import case_contender_and_run
from ragson_server.application.jobs.contenders import contender_name
from ragson_server.application.jobs.schemas import Experiment
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

TRIAL_EVALUATOR_ID: Final = "trial"


@dataclass(frozen=True, slots=True)
class _TrialTarget:
    label: str
    variables: EvaluatorVariables


class AnswerLoader(Protocol):
    async def __call__(
        self, experiment_id: str, *, case_id: str, contender_id: str
    ) -> Experiment: ...


class EvaluatorTrialService:
    """Scores sample answers or one stored answer with an evaluator that is not saved yet."""

    def __init__(
        self,
        *,
        custom_evaluator: CustomEvaluator | None,
        load_answer: AnswerLoader,
    ) -> None:
        self._custom_evaluator = custom_evaluator
        self._load_answer = load_answer

    async def trial(self, request: EvaluatorTrialRequest) -> EvaluatorTrial:
        if self._custom_evaluator is None:
            raise EvaluatorTrialNeedsDecisionModelError()
        definition = _trial_definition(request.evaluator)
        targets = await self._targets(request.target)
        outcomes = [
            await self._custom_evaluator.evaluate_answer(
                CustomEvaluationRequest(evaluator=definition, variables=target.variables)
            )
            for target in targets
        ]
        cost_usd = _summed_cost(outcomes)
        logger.info(
            "evaluator_trial_scored",
            target=request.target.kind,
            scores=[outcome.score for outcome in outcomes],
            cost_usd=cost_usd,
        )
        return EvaluatorTrial(
            results=[
                _trial_result(target, outcome)
                for target, outcome in zip(targets, outcomes, strict=True)
            ],
            cost_usd=cost_usd,
        )

    async def _targets(
        self, target: EvaluatorTrialSamples | EvaluatorTrialAnswer
    ) -> tuple[_TrialTarget, ...]:
        if isinstance(target, EvaluatorTrialSamples):
            return tuple(
                _TrialTarget(label=sample.label, variables=sample.variables)
                for sample in EVALUATOR_SAMPLES
            )
        return (await self._answer_target(target),)

    async def _answer_target(self, target: EvaluatorTrialAnswer) -> _TrialTarget:
        experiment = await self._load_answer(
            target.experiment_id, case_id=target.case_id, contender_id=target.contender_id
        )
        case_result, contender, run = case_contender_and_run(
            experiment, target.case_id, target.contender_id
        )
        if run.result is None:
            raise TrialAnswerMissingError(
                experiment_id=target.experiment_id,
                case_id=target.case_id,
                contender_id=target.contender_id,
            )
        case = case_result.case.model_copy(
            update={"category": case_result.case.category or case_result.category}
        )
        return _TrialTarget(
            label=contender_name(contender), variables=answer_variables(run.result, case)
        )


def _trial_definition(evaluator: EvaluatorWrite) -> CustomEvaluatorDefinition:
    return CustomEvaluatorDefinition(
        evaluator_id=TRIAL_EVALUATOR_ID,
        name=evaluator.name,
        instruction=evaluator.instruction,
        pass_criterion=evaluator.pass_criterion,
        fail_criterion=evaluator.fail_criterion,
    )


def _trial_result(target: _TrialTarget, outcome: CustomEvaluationResult) -> EvaluatorTrialResult:
    return EvaluatorTrialResult(
        label=target.label,
        question=target.variables.question,
        answer=target.variables.answer,
        score=outcome.score,
        reason=outcome.reason,
    )


def _summed_cost(outcomes: list[CustomEvaluationResult]) -> float | None:
    usages = [outcome.usage for outcome in outcomes if outcome.usage is not None]
    if not usages:
        return None
    return summed_usage(usages).cost_usd
