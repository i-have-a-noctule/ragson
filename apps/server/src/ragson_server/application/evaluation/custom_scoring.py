from dataclasses import dataclass
from typing import Final

from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_sdk.evaluation.errors import CustomEvaluatorError
from ragson_sdk.evaluation.evaluator_prompts import answer_variables
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    CustomEvaluationRequest,
    EvaluationCase,
)
from ragson_sdk.strategies.schemas import RAGResult
from ragson_server.application.evaluators.schemas import StoredEvaluator


@dataclass(frozen=True)
class CustomScoringRequest:
    evaluation: AnswerEvaluation
    result: RAGResult
    case: EvaluationCase


@dataclass(frozen=True)
class CustomScoring:
    """Scores an answer with each evaluator of the experiment; one failure stays on its key."""

    evaluators: tuple[StoredEvaluator, ...]
    custom_evaluator: CustomEvaluator | None

    async def scored(self, request: CustomScoringRequest) -> AnswerEvaluation:
        if not self.evaluators or self.custom_evaluator is None:
            return request.evaluation
        variables = answer_variables(request.result, request.case)
        scores: dict[str, float | None] = {}
        reasons: dict[str, str] = {}
        errors: dict[str, str] = {}
        usages: list[ModelUsage] = []
        for evaluator in self.evaluators:
            definition = evaluator.as_definition()
            key = definition.metric_key
            try:
                outcome = await self.custom_evaluator.evaluate_answer(
                    CustomEvaluationRequest(evaluator=definition, variables=variables)
                )
            except CustomEvaluatorError as error:
                scores[key] = None
                errors[key] = str(error)
                continue
            scores[key] = outcome.score
            reasons[key] = outcome.reason
            if outcome.usage is not None:
                usages.append(outcome.usage)
        return request.evaluation.model_copy(
            update={
                "custom_metrics": scores,
                "custom_metric_reasons": reasons,
                "custom_metric_errors": errors,
                "custom_usage": summed_usage(usages) if usages else None,
            }
        )


NO_CUSTOM_SCORING: Final = CustomScoring(evaluators=(), custom_evaluator=None)
