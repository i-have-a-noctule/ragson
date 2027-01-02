import asyncio
import math
from collections.abc import Sequence
from functools import partial
from typing import get_args

from typing_extensions import TypeIs

from ragson_sdk.answering.citations import strip_citations
from ragson_sdk.answering.prompts import prompt_text
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import ModelUnavailableError, ProviderAccountPausedError
from ragson_sdk.core.fan_out import fan_out
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.errors import EmbeddingFailedError
from ragson_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from ragson_sdk.evaluation.base import AnswerJudge, Gate, HallucinationDetector, Metric
from ragson_sdk.evaluation.errors import AnswerJudgeError, HallucinationDetectorError
from ragson_sdk.evaluation.grounding import unsupported_figures
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    AnswerJudgmentRequest,
    ContextSimilarity,
    EvaluationEvidence,
    HallucinationDetectionRequest,
    HallucinationDetectionResult,
    JudgeIdentity,
    JudgeOutcome,
    JudgePrompt,
    MetricName,
    MetricValue,
    ReferenceFreeMetric,
    ReferenceMetric,
    ScoringSwitches,
)
from ragson_sdk.evaluation.text_analysis import is_refusal
from ragson_sdk.strategies.schemas import RAGResult
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.tracing.schemas import TraceScore

MAXIMUM_EMBEDDED_CHUNK_CHARACTERS = 2000
SCORE_NAME_PREFIX = "evaluation"
PASSED_SCORE = 1.0
FAILED_SCORE = 0.0
REFERENCE_METRIC_NAMES: frozenset[str] = frozenset(get_args(ReferenceMetric))
REFERENCE_FREE_METRIC_NAMES: frozenset[str] = frozenset(get_args(ReferenceFreeMetric))


def _context_texts(result: RAGResult) -> tuple[str, ...]:
    """The passages as the answer model read them: clipped as the answer prompt clips them."""
    return tuple(prompt_text(chunk) for chunk in result.passages_read())


def _cosine_similarity(first: EmbeddingVector, second: EmbeddingVector) -> float:
    dot_product = sum(
        first_component * second_component
        for first_component, second_component in zip(first, second, strict=True)
    )
    norm_product = math.hypot(*first) * math.hypot(*second)
    return dot_product / norm_product if norm_product else 0.0


def _highest_similarity(question: EmbeddingVector, vectors: Sequence[EmbeddingVector]) -> float:
    # A cosine is in [-1, 1], and a score is in [0, 1]: an opposite passage is as useless as none.
    highest = max(_cosine_similarity(question, vector) for vector in vectors)
    return min(max(highest, 0.0), 1.0)


def _reference_free_metrics(
    metric_values: Sequence[MetricValue],
) -> dict[ReferenceFreeMetric, float | None]:
    reference_free_metrics: dict[ReferenceFreeMetric, float | None] = {}
    for metric_value in metric_values:
        if _is_reference_free(metric_value.metric):
            reference_free_metrics[metric_value.metric] = metric_value.value
    return reference_free_metrics


def _reference_metrics(metric_values: Sequence[MetricValue]) -> dict[ReferenceMetric, float | None]:
    reference_metrics: dict[ReferenceMetric, float | None] = {}
    for metric_value in metric_values:
        if _is_reference(metric_value.metric):
            reference_metrics[metric_value.metric] = metric_value.value
    return reference_metrics


def _is_reference_free(metric: MetricName) -> TypeIs[ReferenceFreeMetric]:
    return metric in REFERENCE_FREE_METRIC_NAMES


def _is_reference(metric: MetricName) -> TypeIs[ReferenceMetric]:
    return metric in REFERENCE_METRIC_NAMES


async def _not_measured() -> None:
    """The result of a check that the scoring turns off."""


class AnswerEvaluator:
    def __init__(
        self,
        *,
        hallucination_detector: HallucinationDetector,
        embedding_model: EmbeddingModel,
        judge: AnswerJudge | None,
        metrics: Sequence[Metric],
        gates: Sequence[Gate],
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._hallucination_detector = hallucination_detector
        self._embedding_model = embedding_model
        self._judge = judge
        self._metrics = tuple(metrics)
        self._gates = tuple(gates)
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    async def warm_up(self, scoring: ScoringSwitches) -> None:
        """Loads the local models this scoring uses, so the first scored answers do not wait."""
        if scoring.hallucination_check:
            await self._hallucination_detector.warm_up()
        if scoring.context_similarity:
            await self._embedding_model.warm_up()

    async def evaluate(self, request: AnswerEvaluationRequest) -> AnswerEvaluation:
        result = request.result
        scoring = request.scoring
        hallucination_errors: list[str] = []
        similarity_errors: list[str] = []
        answer_prose = strip_citations(result.answer)
        # No check reads another one, and an answer holds a run slot until all of them end.
        judge_check = asyncio.ensure_future(self._judge_outcome(request, answer_prose))
        hallucination_check = asyncio.ensure_future(
            self._detected_hallucinations(result, answer_prose, hallucination_errors)
            if scoring.hallucination_check
            else _not_measured()
        )
        similarity_check = asyncio.ensure_future(
            self._context_similarity(result, similarity_errors)
            if scoring.context_similarity
            else _not_measured()
        )
        # Every check ends before an error rises, so the usage of a paid call is recorded.
        await asyncio.gather(
            judge_check, hallucination_check, similarity_check, return_exceptions=True
        )
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._measured,
            request,
            answer_prose=answer_prose,
            judge_outcome=judge_check.result(),
            hallucination=hallucination_check.result(),
            context_similarity=similarity_check.result(),
            collection_errors=(*hallucination_errors, *similarity_errors),
        )

    def _measured(
        self,
        request: AnswerEvaluationRequest,
        *,
        answer_prose: str,
        judge_outcome: JudgeOutcome,
        hallucination: HallucinationDetectionResult | None,
        context_similarity: ContextSimilarity | None,
        collection_errors: Sequence[str],
    ) -> AnswerEvaluation:
        result = request.result
        evidence = EvaluationEvidence(
            result=result,
            case=request.case,
            answer_prose=answer_prose,
            answer_is_refusal=result.refused or is_refusal(result.answer),
            unsupported_figures=tuple(
                unsupported_figures(result.answer, result.query, result.passages_read())
            ),
            hallucination=hallucination,
            context_similarity=context_similarity.value if context_similarity else None,
            judgment=judge_outcome.judgment,
            judgment_error=judge_outcome.error,
        )
        metric_values = [
            metric_value
            for metric_value in (metric.measure(evidence) for metric in self._metrics)
            if metric_value.applicable
        ]
        metric_errors: dict[MetricName, str] = {
            metric_value.metric: metric_value.error
            for metric_value in metric_values
            if metric_value.error is not None
        }
        metric_reasons: dict[MetricName, str] = {
            metric_value.metric: metric_value.reason
            for metric_value in metric_values
            if metric_value.reason is not None
        }
        gates = tuple(gate.check(evidence) for gate in self._gates)
        judgment = judge_outcome.judgment
        return AnswerEvaluation(
            passed=all(gate.status != "failed" for gate in gates),
            gates=gates,
            unsupported_figures=evidence.unsupported_figures,
            flagged_spans=evidence.hallucination.flagged_spans if evidence.hallucination else (),
            reference_free_metrics=_reference_free_metrics(metric_values),
            reference_metrics=_reference_metrics(metric_values),
            evaluation_errors=(*collection_errors, *metric_errors.values()),
            metric_errors=metric_errors,
            metric_reasons=metric_reasons,
            judge_usage=judgment.usage if judgment else None,
            judge_model=self._judge.model_name if judgment and self._judge else None,
            judge_prompt_version=judgment.prompt_version if judgment else None,
            context_similarity_usage=context_similarity.usage if context_similarity else None,
        )

    def judge_identity_for(self, prompts: Sequence[JudgePrompt]) -> JudgeIdentity | None:
        if self._judge is None:
            return None
        return JudgeIdentity(
            model_name=self._judge.model_name,
            prompt_version=self._judge.prompt_version_for(prompts),
        )

    def record_scores(self, evaluation: AnswerEvaluation, *, trace_id: str | None) -> None:
        if trace_id is None:
            return
        for gate in evaluation.gates:
            if gate.status == "not_evaluated":
                continue
            self._tracing.score(
                TraceScore(
                    trace_id=trace_id,
                    name=f"{SCORE_NAME_PREFIX}.gate.{gate.name}",
                    value=PASSED_SCORE if gate.status == "passed" else FAILED_SCORE,
                    comment=gate.detail or None,
                )
            )
        self._tracing.score(
            TraceScore(
                trace_id=trace_id,
                name=f"{SCORE_NAME_PREFIX}.passed",
                value=PASSED_SCORE if evaluation.passed else FAILED_SCORE,
            )
        )
        measured_metrics: dict[str, float | None] = {
            **evaluation.reference_free_metrics,
            **evaluation.reference_metrics,
        }
        for metric, value in measured_metrics.items():
            if value is not None:
                self._tracing.score(
                    TraceScore(trace_id=trace_id, name=f"{SCORE_NAME_PREFIX}.{metric}", value=value)
                )
        self._tracing.flush()

    async def _judge_outcome(
        self, request: AnswerEvaluationRequest, answer_prose: str
    ) -> JudgeOutcome:
        if self._judge is None or not request.scoring.judge:
            return JudgeOutcome()
        judgment_request = AnswerJudgmentRequest(
            question=request.result.query,
            answer=answer_prose,
            context_texts=_context_texts(request.result),
            expected_answer=request.case.expected_answer if request.case else None,
            prompts=request.judge_prompts,
        )
        try:
            return JudgeOutcome(judgment=await self._judge.judge(judgment_request))
        except AnswerJudgeError as error:
            return JudgeOutcome(error=str(error))

    async def _detected_hallucinations(
        self, result: RAGResult, answer_prose: str, collection_errors: list[str]
    ) -> HallucinationDetectionResult | None:
        try:
            return await self._hallucination_detector.detect(
                HallucinationDetectionRequest(
                    question=result.query,
                    context_texts=_context_texts(result),
                    answer=answer_prose,
                )
            )
        except (HallucinationDetectorError, ModelUnavailableError) as error:
            collection_errors.append(str(error))
            return None

    async def _context_similarity(
        self, result: RAGResult, collection_errors: list[str]
    ) -> ContextSimilarity | None:
        if not result.chunks:
            return None
        try:
            return await self._question_context_similarity(result.query, result.chunks)
        except ProviderAccountPausedError:
            raise
        except EmbeddingFailedError as error:
            collection_errors.append(str(error))
            return None

    async def _question_context_similarity(
        self, question: str, chunks: Sequence[RetrievedChunk]
    ) -> ContextSimilarity:
        chunk_texts = tuple(chunk.text[:MAXIMUM_EMBEDDED_CHUNK_CHARACTERS] for chunk in chunks)
        question_embedding, chunk_embeddings = await fan_out(
            [
                partial(
                    self._embedding_model.embed,
                    EmbeddingRequest(texts=(question,), input_type="query"),
                ),
                partial(
                    self._embedding_model.embed,
                    EmbeddingRequest(texts=chunk_texts, input_type="document"),
                ),
            ]
        )
        similarity = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            _highest_similarity,
            question_embedding.vectors[0],
            chunk_embeddings.vectors,
        )
        return ContextSimilarity(
            value=similarity, usage=question_embedding.usage.plus(chunk_embeddings.usage)
        )
