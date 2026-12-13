from typing import override

from ragson_sdk.evaluation.base import Gate
from ragson_sdk.evaluation.schemas import EvaluationEvidence, GateResult
from ragson_sdk.evaluation.text_analysis import is_refusal
from ragson_sdk.tracing.base import TracingRuntime

FIGURE_SEPARATOR = ", "
NO_PASSAGE_DETAIL = "no passage was retrieved"


class UnsupportedFiguresGate(Gate):
    name = "unsupported_figures"

    @override
    def _check(self, evidence: EvaluationEvidence) -> GateResult:
        if evidence.unsupported_figures:
            return GateResult(
                name=self.name,
                status="failed",
                detail=FIGURE_SEPARATOR.join(evidence.unsupported_figures),
            )
        return GateResult(name=self.name, status="passed")


class HallucinationDetectorGate(Gate):
    name = "hallucination_detector"

    def __init__(self, *, maximum_fraction: float, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._maximum_fraction = maximum_fraction

    @override
    def _check(self, evidence: EvaluationEvidence) -> GateResult:
        if evidence.hallucination is None:
            return GateResult(name=self.name, status="not_evaluated")
        hallucinated_fraction = evidence.hallucination.hallucinated_character_fraction
        exceeds_maximum = hallucinated_fraction > self._maximum_fraction
        return GateResult(
            name=self.name,
            status="failed" if exceeds_maximum else "passed",
            detail=(
                f"hallucinated fraction {hallucinated_fraction:.3f} "
                f"(maximum {self._maximum_fraction})"
            ),
        )


class RetrievalAnswerMismatchGate(Gate):
    name = "retrieval_answer_mismatch"

    def __init__(self, *, minimum_similarity: float, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._minimum_similarity = minimum_similarity

    @override
    def _check(self, evidence: EvaluationEvidence) -> GateResult:
        if not evidence.result.chunks:
            # The pipeline marks every answer without passages as refused, so only the text
            # tells a refusal from a confident answer that rests on nothing.
            return GateResult(
                name=self.name,
                status="passed" if is_refusal(evidence.result.answer) else "failed",
                detail=NO_PASSAGE_DETAIL,
            )
        similarity = evidence.context_similarity
        if similarity is None:
            return GateResult(name=self.name, status="not_evaluated")
        is_confident_answer_without_evidence = (
            similarity < self._minimum_similarity and not evidence.answer_is_refusal
        )
        return GateResult(
            name=self.name,
            status="failed" if is_confident_answer_without_evidence else "passed",
            detail=(
                f"question-context similarity {similarity:.3f} (minimum {self._minimum_similarity})"
            ),
        )
