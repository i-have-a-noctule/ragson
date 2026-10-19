from typing_extensions import override

from rag_sdk.evaluation.base import Metric
from rag_sdk.evaluation.schemas import EvaluationEvidence, MetricReading
from rag_sdk.tracing.base import TracingRuntime


class HallucinatedCharacterFraction(Metric):
    name = "hallucinated_character_fraction"

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if evidence.hallucination is None:
            return MetricReading()
        fraction = evidence.hallucination.hallucinated_character_fraction
        return MetricReading(
            value=fraction, reason=f"hallucinated fraction {fraction:.3f} of answer characters"
        )


class QuestionContextSimilarity(Metric):
    name = "question_context_similarity"

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if evidence.context_similarity is None:
            return MetricReading()
        return MetricReading(
            value=evidence.context_similarity,
            reason=f"maximum question-context cosine similarity {evidence.context_similarity:.3f}",
        )


class OverRefusal(Metric):
    name = "over_refusal"

    REFUSED_DESPITE_RELEVANT_CONTEXT = "answer is a refusal although context similarity is relevant"
    NOT_OVER_REFUSAL = "answer is not a refusal or context similarity is low"

    def __init__(
        self, *, minimum_context_similarity: float, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._minimum_context_similarity = minimum_context_similarity

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        if evidence.context_similarity is None:
            return MetricReading()
        refused_despite_relevant_context = (
            evidence.answer_is_refusal
            and evidence.context_similarity >= self._minimum_context_similarity
        )
        return MetricReading(
            value=float(refused_despite_relevant_context),
            reason=(
                self.REFUSED_DESPITE_RELEVANT_CONTEXT
                if refused_despite_relevant_context
                else self.NOT_OVER_REFUSAL
            ),
        )
