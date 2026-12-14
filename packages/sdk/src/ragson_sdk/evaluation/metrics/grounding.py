from typing import override

from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.grounding import citations_outside_context, sentence_support
from ragson_sdk.evaluation.schemas import EvaluationEvidence, MetricReading


class UnsupportedFigureCount(Metric):
    name = "unsupported_figure_count"

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        unsupported_count = len(evidence.unsupported_figures)
        return MetricReading(
            value=float(unsupported_count),
            reason=(
                f"{unsupported_count} figures or proper names absent from question and context"
            ),
        )


class SentenceSupport(Metric):
    name = "sentence_support"

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        support = sentence_support(evidence.result.answer, evidence.result.passages_read())
        if support is None:
            return MetricReading()
        return MetricReading(value=support, reason=f"mean per-sentence token support {support:.3f}")


class CitationsOutsideContextCount(Metric):
    name = "citations_outside_context_count"

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        outside_count = citations_outside_context(
            evidence.result.answer, evidence.result.passages_read()
        )
        return MetricReading(
            value=float(outside_count),
            reason=f"{outside_count} cited paths not among retrieved concept paths",
        )
