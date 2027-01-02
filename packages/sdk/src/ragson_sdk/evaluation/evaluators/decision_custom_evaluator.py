from typing import override

from ragson_sdk.core.errors import ProviderAccountPausedError
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import DecisionFailedError
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_sdk.evaluation.errors import CustomEvaluatorError
from ragson_sdk.evaluation.evaluator_prompts import (
    instruction_with_references,
    missing_values,
    referenced_values,
)
from ragson_sdk.evaluation.schemas import (
    CustomEvaluationRequest,
    CustomEvaluationResult,
    CustomEvaluatorName,
)
from ragson_sdk.tracing.base import TracingRuntime

PASS_OPTION = "true"
FAIL_OPTION = "false"


class DecisionCustomEvaluator(CustomEvaluator):
    name = CustomEvaluatorName.DECISION

    def __init__(
        self, *, decision_model: DecisionModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._decision_model = decision_model

    @property
    @override
    def model_name(self) -> str:
        return self._decision_model.model_name

    @override
    async def _evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult:
        evaluator = request.evaluator
        missing = missing_values(evaluator.instruction, request.variables)
        if missing:
            return CustomEvaluationResult(
                evaluator_id=evaluator.evaluator_id,
                score=None,
                reason=f"Not applicable: the case has no {', '.join(sorted(missing))}.",
            )
        question = DecisionQuestion(
            question_id=evaluator.evaluator_id,
            instructions=instruction_with_references(evaluator.instruction),
            criteria={PASS_OPTION: evaluator.pass_criterion, FAIL_OPTION: evaluator.fail_criterion},
        )
        try:
            decision = await self._decision_model.decide(
                DecisionRequest(
                    context=referenced_values(evaluator.instruction, request.variables)
                    or {"answer": request.variables.answer},
                    questions=(question,),
                )
            )
        except ProviderAccountPausedError:
            raise
        except DecisionFailedError as error:
            raise CustomEvaluatorError(f"decision request failed: {error}") from error
        score = decision.probabilities[evaluator.evaluator_id]
        return CustomEvaluationResult(
            evaluator_id=evaluator.evaluator_id,
            score=score,
            reason=f"{evaluator.name}: {score:.0%} chance that the answer passes",
            usage=decision.usage,
        )
