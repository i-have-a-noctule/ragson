from typing_extensions import override

from rag_sdk.evaluation.base import CorrectnessJudge, Metric
from rag_sdk.evaluation.schemas import (
    CorrectnessJudgmentRequest,
    EvaluationEvidence,
    MetricReading,
)
from rag_sdk.tracing.base import TracingRuntime


class CorrectnessProbability(Metric):
    name = "correctness_probability"
    requires_reference = True

    def __init__(
        self, *, judge: CorrectnessJudge | None, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._judge = judge

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if self._judge is None or evidence.case is None:
            return MetricReading()
        judgment = self._judge.judge(
            CorrectnessJudgmentRequest(
                question=evidence.case.question,
                expected_answer=evidence.case.expected_answer,
                answer=evidence.result.answer,
            )
        )
        return MetricReading(
            value=judgment.probability_correct,
            reason=f"decision judge probability correct: {judgment.probability_correct:.2f}",
        )
