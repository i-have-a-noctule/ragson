from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.evaluation.base import AnswerJudge, HallucinationDetector
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.evaluation.registry import (
    GATE_BUILDERS,
    METRIC_BUILDERS,
    EvaluationBuildContext,
)
from ragson_server.config import Settings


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
        self, *, embedding_model: EmbeddingModel, judge: AnswerJudge | None
    ) -> AnswerEvaluator:
        context = EvaluationBuildContext(settings=self._settings)
        return AnswerEvaluator(
            hallucination_detector=self._hallucination_detector,
            embedding_model=embedding_model,
            judge=judge,
            metrics=[build_metric(context) for build_metric in METRIC_BUILDERS.values()],
            gates=[build_gate(context) for build_gate in GATE_BUILDERS.values()],
            tracing=self._tracing,
        )
