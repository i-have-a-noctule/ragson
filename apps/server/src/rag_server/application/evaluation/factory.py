from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.evaluation.base import CorrectnessJudge, HallucinationDetector, Metric
from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.evaluation.gates import (
    HallucinationDetectorGate,
    RetrievalAnswerMismatchGate,
    UnsupportedFiguresGate,
)
from rag_sdk.evaluation.metrics.agentic import (
    DuplicateSearchCount,
    EvidencePathScore,
    ToolCallCount,
)
from rag_sdk.evaluation.metrics.context import (
    HallucinatedCharacterFraction,
    OverRefusal,
    QuestionContextSimilarity,
)
from rag_sdk.evaluation.metrics.correctness import CorrectnessProbability
from rag_sdk.evaluation.metrics.grounding import (
    CitationsOutsideContextCount,
    SentenceSupport,
    UnsupportedFigureCount,
)
from rag_sdk.evaluation.metrics.retrieval import (
    MeanReciprocalRank,
    NormalizedDiscountedCumulativeGain,
    SourceRecall,
    TokenRecall,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_server.config import Settings


class AnswerEvaluatorFactory:
    def __init__(
        self,
        *,
        settings: Settings,
        hallucination_detector: HallucinationDetector,
        tracing: TracingRuntime,
    ) -> None:
        self._settings = settings
        self._hallucination_detector = hallucination_detector
        self._tracing = tracing

    def evaluator(
        self, *, embedding_model: EmbeddingModel, correctness_judge: CorrectnessJudge | None
    ) -> AnswerEvaluator:
        reference_free_metrics: list[Metric] = [
            UnsupportedFigureCount(),
            HallucinatedCharacterFraction(),
            SentenceSupport(),
            CitationsOutsideContextCount(),
            QuestionContextSimilarity(),
            OverRefusal(
                minimum_context_similarity=self._settings.evaluation_over_refusal_context_similarity
            ),
            ToolCallCount(),
            DuplicateSearchCount(),
            EvidencePathScore(),
        ]
        reference_metrics: list[Metric] = [
            CorrectnessProbability(judge=correctness_judge),
            TokenRecall(),
            SourceRecall(),
            MeanReciprocalRank(),
            NormalizedDiscountedCumulativeGain(),
        ]
        return AnswerEvaluator(
            hallucination_detector=self._hallucination_detector,
            embedding_model=embedding_model,
            metrics=[*reference_free_metrics, *reference_metrics],
            gates=[
                UnsupportedFiguresGate(),
                HallucinationDetectorGate(
                    maximum_fraction=self._settings.evaluation_maximum_hallucinated_fraction
                ),
                RetrievalAnswerMismatchGate(
                    minimum_similarity=self._settings.evaluation_minimum_context_similarity
                ),
            ],
            tracing=self._tracing,
        )
