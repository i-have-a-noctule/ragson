from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.evaluation.base import CorrectnessJudge, HallucinationDetector
from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.evaluation.registry import (
    GATE_BUILDERS,
    METRIC_BUILDERS,
    EvaluationBuildContext,
)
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
        context = EvaluationBuildContext(
            settings=self._settings, correctness_judge=correctness_judge
        )
        return AnswerEvaluator(
            hallucination_detector=self._hallucination_detector,
            embedding_model=embedding_model,
            metrics=[build_metric(context) for build_metric in METRIC_BUILDERS.values()],
            gates=[build_gate(context) for build_gate in GATE_BUILDERS.values()],
            tracing=self._tracing,
        )
