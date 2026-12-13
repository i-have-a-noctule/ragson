from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from ragson_sdk.core.component import Component, ModelBackedComponent
from ragson_sdk.evaluation.errors import EvaluationFailedError
from ragson_sdk.evaluation.schemas import (
    AnswerJudgeName,
    AnswerJudgment,
    AnswerJudgmentRequest,
    CustomEvaluationRequest,
    CustomEvaluationResult,
    CustomEvaluatorName,
    EvaluationEvidence,
    FlaggedSpan,
    GateName,
    GateResult,
    HallucinationDetectionRequest,
    HallucinationDetectionResult,
    HallucinationDetectorName,
    JudgePrompt,
    MetricName,
    MetricReading,
    MetricValue,
)
from ragson_sdk.evaluation.text_analysis import hallucinated_character_fraction
from ragson_sdk.strategies.schemas import StrategyName
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

NO_HALLUCINATION = 0.0


class HallucinationDetector(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[HallucinationDetectorName]

    @final
    async def detect(self, request: HallucinationDetectionRequest) -> HallucinationDetectionResult:
        has_nothing_to_check = not request.answer.strip() or not request.context_texts
        if has_nothing_to_check:
            return HallucinationDetectionResult(
                detector=self.name,
                flagged_spans=(),
                hallucinated_character_fraction=NO_HALLUCINATION,
            )
        span = SpanRequest(
            name=self.span_name("hallucination_detection"),
            metadata={"component": self.name, "model": self.model_name},
        )
        with self._tracing.span(span) as observation:
            flagged_spans = tuple(await self._detect(request))
            fraction = hallucinated_character_fraction(request.answer, flagged_spans)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "flagged_spans": len(flagged_spans),
                        "hallucinated_character_fraction": fraction,
                    }
                )
            )
            return HallucinationDetectionResult(
                detector=self.name,
                flagged_spans=flagged_spans,
                hallucinated_character_fraction=fraction,
            )

    @abstractmethod
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]: ...


class AnswerJudge(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[AnswerJudgeName]

    @final
    async def judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment:
        span = SpanRequest(
            name=self.span_name("answer_judgment"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "prompt_version": self.prompt_version_for(request.prompts),
            },
        )
        with self._tracing.span(span) as observation:
            judgment = await self._judge(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        str(criterion): probability
                        for criterion, probability in judgment.probabilities.items()
                    },
                    usage=observation_usage(judgment.usage),
                )
            )
            return judgment

    @abstractmethod
    def prompt_version_for(self, prompts: Sequence[JudgePrompt]) -> str: ...

    @abstractmethod
    async def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment: ...


class CustomEvaluator(ModelBackedComponent):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[CustomEvaluatorName]

    @final
    async def evaluate_answer(self, request: CustomEvaluationRequest) -> CustomEvaluationResult:
        span = SpanRequest(
            name=self.span_name("custom_evaluation"),
            metadata={
                "component": self.name,
                "model": self.model_name,
                "evaluator_id": request.evaluator.evaluator_id,
            },
        )
        with self._tracing.span(span) as observation:
            result = await self._evaluate_answer(request)
            observation.update(
                ObservationUpdate(
                    metadata={"score": result.score},
                    usage=observation_usage(result.usage) if result.usage else None,
                )
            )
            return result

    @abstractmethod
    async def _evaluate_answer(
        self, request: CustomEvaluationRequest
    ) -> CustomEvaluationResult: ...


class Metric(Component):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[MetricName]
    requires_reference: ClassVar[bool] = False
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = None

    @final
    def measure(self, evidence: EvaluationEvidence) -> MetricValue:
        is_for_other_strategies = (
            self.applicable_strategies is not None
            and evidence.result.strategy not in self.applicable_strategies
        )
        lacks_required_reference = self.requires_reference and evidence.case is None
        if is_for_other_strategies or lacks_required_reference:
            return MetricValue(metric=self.name, value=None, applicable=False)
        try:
            reading = self._measure(evidence)
        except EvaluationFailedError as error:
            return MetricValue(metric=self.name, value=None, error=str(error))
        return MetricValue(
            metric=self.name, value=reading.value, reason=reading.reason, applicable=True
        )

    @abstractmethod
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading: ...


class Gate(Component):
    family: ClassVar[str] = "evaluation"
    name: ClassVar[GateName]

    @final
    def check(self, evidence: EvaluationEvidence) -> GateResult:
        return self._check(evidence)

    @abstractmethod
    def _check(self, evidence: EvaluationEvidence) -> GateResult: ...
