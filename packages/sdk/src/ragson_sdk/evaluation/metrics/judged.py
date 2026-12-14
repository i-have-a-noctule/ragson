from typing import ClassVar, override

from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.errors import EvaluationFailedError
from ragson_sdk.evaluation.schemas import EvaluationEvidence, JudgeCriterion, MetricReading


class JudgedCriterion(Metric):
    criterion: ClassVar[JudgeCriterion]
    reason_label: ClassVar[str]

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if evidence.judgment_error is not None:
            raise EvaluationFailedError(evidence.judgment_error)
        if evidence.judgment is None:
            return MetricReading()
        probability = evidence.judgment.probabilities.get(self.criterion)
        if probability is None:
            return MetricReading()
        return MetricReading(
            value=probability,
            reason=f"judge probability that the answer is {self.reason_label}: {probability:.2f}",
        )


class JudgedCorrectness(JudgedCriterion):
    name = "correctness_probability"
    criterion = "correctness_probability"
    reason_label = "correct"
    requires_reference = True


class JudgedCompleteness(JudgedCriterion):
    name = "answer_completeness"
    criterion = "answer_completeness"
    reason_label = "complete"
    requires_reference = True


class JudgedFaithfulness(JudgedCriterion):
    name = "context_faithfulness"
    criterion = "context_faithfulness"
    reason_label = "faithful to the context"


class JudgedRelevance(JudgedCriterion):
    name = "question_relevance"
    criterion = "question_relevance"
    reason_label = "relevant to the question"
