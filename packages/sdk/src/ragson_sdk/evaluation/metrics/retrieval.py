import math
from collections.abc import Sequence
from typing import override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.schemas import EvaluationCase, EvaluationEvidence, MetricReading
from ragson_sdk.evaluation.text_analysis import content_tokens, word_tokens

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
        answer_tokens = set(content_tokens(evidence.answer_prose))
        matched_tokens = len(expected_tokens & answer_tokens)
        expected_token_count = len(expected_tokens)
        return MetricReading(
            value=matched_tokens / expected_token_count,
            reason=(
                f"{matched_tokens}/{expected_token_count} "
                "expected answer tokens present in the answer"
            ),
        )


def _longest_common_subsequence_length(first: Sequence[str], second: Sequence[str]) -> int:
    previous_row = [0] * (len(second) + 1)
    for first_token in first:
        current_row = [0]
        for position, second_token in enumerate(second, start=1):
            current_row.append(
                previous_row[position - 1] + 1
                if first_token == second_token
                else max(previous_row[position], current_row[-1])
            )
        previous_row = current_row
    return previous_row[-1]


def _f1_score(precision: float, recall: float) -> float:
    return 2 * precision * recall / (precision + recall)


class RougeL(Metric):
    name = "rouge_l_f1"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_tokens = word_tokens(_reference_case(evidence).expected_answer)
        if not expected_tokens:
            return MetricReading()
        answer_tokens = word_tokens(evidence.answer_prose)
        common_length = _longest_common_subsequence_length(answer_tokens, expected_tokens)
        if common_length == 0:
            return MetricReading(
                value=0.0, reason="no common word sequence with the expected answer"
            )
        precision = common_length / len(answer_tokens)
        recall = common_length / len(expected_tokens)
        return MetricReading(
            value=_f1_score(precision, recall),
            reason=(
                f"longest common sequence of {common_length} words: "
                f"precision {precision:.2f}, recall {recall:.2f}"
            ),
        )


class HitRateAtK(Metric):
    name = "hit_rate_at_k"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_paths = _reference_case(evidence).expected_source_paths
        if not expected_paths:
            return MetricReading()
        ranked_paths = _ranked_source_paths(evidence.result.chunks)
        has_expected_source = any(path in expected_paths for path in ranked_paths)
        return MetricReading(
            value=1.0 if has_expected_source else 0.0,
            reason=(
                f"{'an' if has_expected_source else 'no'} expected source among the "
                f"{len(ranked_paths)} sources sent (k={len(ranked_paths)})"
            ),
        )


class PrecisionAtK(Metric):
    name = "precision_at_k"
    requires_reference = True

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        expected_paths = _reference_case(evidence).expected_source_paths
        ranked_paths = _ranked_source_paths(evidence.result.chunks)
        if not expected_paths or not ranked_paths:
            return MetricReading()
        matched_paths = sum(path in expected_paths for path in ranked_paths)
        return MetricReading(
            value=matched_paths / len(ranked_paths),
            reason=(
                f"{matched_paths}/{len(ranked_paths)} sources sent are expected "
                f"(k={len(ranked_paths)})"
            ),
        )
