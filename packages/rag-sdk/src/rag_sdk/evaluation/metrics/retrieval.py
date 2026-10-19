import math
from collections.abc import Sequence

from typing_extensions import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.evaluation.base import Metric
from rag_sdk.evaluation.schemas import EvaluationCase, EvaluationEvidence, MetricReading
from rag_sdk.evaluation.text_analysis import content_tokens

FIRST_RANK = 1


def _ranked_source_paths(chunks: Sequence[RetrievedChunk]) -> list[str]:
    return list(dict.fromkeys(chunk.concept_path for chunk in chunks))


def _reference_case(evidence: EvaluationEvidence) -> EvaluationCase:
    if evidence.case is None:
        raise ValueError("reference metrics are measured only with an evaluation case")
    return evidence.case


def _discount(rank: int) -> float:
    return 1 / math.log2(rank + 1)


class SourceRecall(Metric):
    name = "source_recall"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_paths = _reference_case(evidence).expected_source_paths
        if not expected_paths:
            return MetricReading()
        ranked_paths = _ranked_source_paths(evidence.result.chunks)
        matched_paths = sum(path in ranked_paths for path in expected_paths)
        return MetricReading(
            value=matched_paths / len(expected_paths),
            reason=f"{matched_paths}/{len(expected_paths)} expected source paths retrieved",
        )


class MeanReciprocalRank(Metric):
    name = "mean_reciprocal_rank"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_paths = _reference_case(evidence).expected_source_paths
        if not expected_paths:
            return MetricReading()
        ranked_paths = _ranked_source_paths(evidence.result.chunks)
        value = next(
            (
                1 / rank
                for rank, path in enumerate(ranked_paths, start=FIRST_RANK)
                if path in expected_paths
            ),
            0.0,
        )
        return MetricReading(
            value=value, reason=f"first expected source at rank reciprocal {value:.3f}"
        )


class NormalizedDiscountedCumulativeGain(Metric):
    name = "normalized_discounted_cumulative_gain"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_paths = _reference_case(evidence).expected_source_paths
        if not expected_paths:
            return MetricReading()
        ranked_paths = _ranked_source_paths(evidence.result.chunks)
        discounted_gain = sum(
            _discount(rank)
            for rank, path in enumerate(ranked_paths, start=FIRST_RANK)
            if path in expected_paths
        )
        ideal_hit_count = min(len(expected_paths), len(ranked_paths)) or 1
        ideal_discounted_gain = sum(
            _discount(rank) for rank in range(FIRST_RANK, ideal_hit_count + 1)
        )
        value = discounted_gain / ideal_discounted_gain
        return MetricReading(
            value=value, reason=f"discounted gain over expected source ranks: {value:.3f}"
        )


class TokenRecall(Metric):
    name = "token_recall"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_tokens = set(content_tokens(_reference_case(evidence).expected_answer))
        if not expected_tokens:
            return MetricReading()
        answer_tokens = set(content_tokens(evidence.result.answer))
        matched_tokens = len(expected_tokens & answer_tokens)
        expected_token_count = len(expected_tokens)
        return MetricReading(
            value=matched_tokens / expected_token_count,
            reason=(
                f"{matched_tokens}/{expected_token_count} "
                "expected answer tokens present in the answer"
            ),
        )
