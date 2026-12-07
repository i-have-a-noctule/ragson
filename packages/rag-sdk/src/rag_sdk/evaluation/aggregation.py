import random
from collections import defaultdict
from statistics import fmean
from typing import get_args

from rag_sdk.evaluation.schemas import (
    CalibrationReport,
    GateCalibration,
    GateName,
    MetricSummary,
    ReferenceFreeMetric,
    ScorecardMetric,
    ScoredAnswer,
    SignalCalibration,
    StrategyScorecard,
)

BOOTSTRAP_RESAMPLE_COUNT = 1000
CONFIDENCE_LEVEL = 0.95
CORRECTNESS_THRESHOLD = 0.5
HIGHER_VALUE_SIGNALS_INCORRECT: dict[ReferenceFreeMetric, bool] = {
    "unsupported_figure_count": True,
    "hallucinated_character_fraction": True,
    "citations_outside_context_count": True,
    "sentence_support": False,
    "question_context_similarity": False,
    "cross_strategy_agreement": False,
}


def summarize(values: list[float], *, random_seed: int) -> MetricSummary:
    generator = random.Random(random_seed)
    resampled_means = sorted(
        fmean(generator.choices(values, k=len(values))) for _ in range(BOOTSTRAP_RESAMPLE_COUNT)
    )
    tail_fraction = (1 - CONFIDENCE_LEVEL) / 2
    low_position = int(tail_fraction * BOOTSTRAP_RESAMPLE_COUNT)
    high_position = int((1 - tail_fraction) * BOOTSTRAP_RESAMPLE_COUNT) - 1
    return MetricSummary(
        mean=fmean(values),
        confidence_interval_low=resampled_means[low_position],
        confidence_interval_high=resampled_means[high_position],
        sample_count=len(values),
    )


def scorecard_values(scored_answer: ScoredAnswer) -> dict[ScorecardMetric, float]:
    evaluation = scored_answer.evaluation
    measured_metrics: dict[ScorecardMetric, float | None] = {
        **evaluation.reference_free_metrics,
        **evaluation.reference_metrics,
    }
    return {
        **{name: value for name, value in measured_metrics.items() if value is not None},
        "gate_pass_rate": 1.0 if evaluation.passed else 0.0,
        "latency_ms": scored_answer.latency_ms,
        "total_tokens": float(scored_answer.total_tokens),
    }


def _summaries(
    values_by_metric: dict[ScorecardMetric, list[float]], *, random_seed: int
) -> dict[ScorecardMetric, MetricSummary]:
    return {
        metric: summarize(values, random_seed=random_seed)
        for metric, values in values_by_metric.items()
        if values
    }


def _paired_differences(
    answers: list[ScoredAnswer],
    baseline_answers: list[ScoredAnswer],
    *,
    random_seed: int,
) -> dict[ScorecardMetric, MetricSummary]:
    baseline_values_by_case = {
        answer.case_id: scorecard_values(answer) for answer in baseline_answers
    }
    differences: dict[ScorecardMetric, list[float]] = defaultdict(list)
    for answer in answers:
        baseline_values = baseline_values_by_case.get(answer.case_id, {})
        for metric, value in scorecard_values(answer).items():
            if metric in baseline_values:
                differences[metric].append(value - baseline_values[metric])
    return _summaries(differences, random_seed=random_seed)


def _metric_values(answers: list[ScoredAnswer]) -> dict[ScorecardMetric, list[float]]:
    values_by_metric: dict[ScorecardMetric, list[float]] = defaultdict(list)
    for answer in answers:
        for metric, value in scorecard_values(answer).items():
            values_by_metric[metric].append(value)
    return values_by_metric


def build_scorecards(
    scored_answers: list[ScoredAnswer], baseline_contender_id: str, *, random_seed: int
) -> list[StrategyScorecard]:
    answers_by_contender: dict[str, list[ScoredAnswer]] = defaultdict(list)
    for answer in scored_answers:
        answers_by_contender[answer.contender_id].append(answer)
    baseline_answers = answers_by_contender.get(baseline_contender_id, [])
    scorecards: list[StrategyScorecard] = []
    for contender_id, answers in answers_by_contender.items():
        first_answer = answers[0]
        is_baseline = contender_id == baseline_contender_id
        scorecards.append(
            StrategyScorecard(
                contender_id=contender_id,
                strategy=first_answer.strategy,
                index_id=first_answer.index_id,
                metrics=_summaries(_metric_values(answers), random_seed=random_seed),
                difference_from_baseline=(
                    {}
                    if is_baseline
                    else _paired_differences(answers, baseline_answers, random_seed=random_seed)
                ),
            )
        )
    return scorecards


def _is_incorrect(answer: ScoredAnswer) -> bool:
    probability_correct = answer.evaluation.reference_metrics.get("correctness_probability")
    return probability_correct is not None and probability_correct < CORRECTNESS_THRESHOLD


def _gate_status(answer: ScoredAnswer, gate: GateName) -> str:
    return next(
        (result.status for result in answer.evaluation.gates if result.name == gate),
        "not_evaluated",
    )


def _gate_calibration(gate: GateName, labeled_answers: list[ScoredAnswer]) -> GateCalibration:
    outcomes = [
        (_gate_status(answer, gate) == "failed", _is_incorrect(answer))
        for answer in labeled_answers
        if _gate_status(answer, gate) != "not_evaluated"
    ]
    return GateCalibration(
        gate=gate,
        failed_and_incorrect=outcomes.count((True, True)),
        failed_but_correct=outcomes.count((True, False)),
        passed_but_incorrect=outcomes.count((False, True)),
        passed_and_correct=outcomes.count((False, False)),
    )


def area_under_roc_curve(positive_scores: list[float], negative_scores: list[float]) -> float:
    pair_wins = sum(
        1.0 if positive > negative else 0.5 if positive == negative else 0.0
        for positive in positive_scores
        for negative in negative_scores
    )
    return pair_wins / (len(positive_scores) * len(negative_scores))


def _youden_index(
    threshold: float, positive_scores: list[float], negative_scores: list[float]
) -> float:
    true_positive_rate = sum(score >= threshold for score in positive_scores) / len(positive_scores)
    false_positive_rate = sum(score >= threshold for score in negative_scores) / len(
        negative_scores
    )
    return true_positive_rate - false_positive_rate


def best_youden_threshold(positive_scores: list[float], negative_scores: list[float]) -> float:
    candidate_thresholds = sorted(set(positive_scores) | set(negative_scores))
    return max(
        candidate_thresholds,
        key=lambda threshold: _youden_index(threshold, positive_scores, negative_scores),
    )


def _signal_calibration(
    metric: ReferenceFreeMetric, labeled_answers: list[ScoredAnswer]
) -> SignalCalibration | None:
    orientation = 1.0 if HIGHER_VALUE_SIGNALS_INCORRECT[metric] else -1.0
    incorrect_scores: list[float] = []
    correct_scores: list[float] = []
    for answer in labeled_answers:
        value = answer.evaluation.reference_free_metrics.get(metric)
        if value is None:
            continue
        target = incorrect_scores if _is_incorrect(answer) else correct_scores
        target.append(orientation * value)
    if not incorrect_scores or not correct_scores:
        return None
    return SignalCalibration(
        metric=metric,
        area_under_roc_curve=area_under_roc_curve(incorrect_scores, correct_scores),
        best_threshold=orientation * best_youden_threshold(incorrect_scores, correct_scores),
        sample_count=len(incorrect_scores) + len(correct_scores),
    )


def build_calibration(scored_answers: list[ScoredAnswer]) -> CalibrationReport | None:
    labeled_answers = [
        answer
        for answer in scored_answers
        if answer.evaluation.reference_metrics.get("correctness_probability") is not None
    ]
    if not labeled_answers:
        return None
    signals = [
        calibration
        for metric in HIGHER_VALUE_SIGNALS_INCORRECT
        if (calibration := _signal_calibration(metric, labeled_answers)) is not None
    ]
    return CalibrationReport(
        correctness_threshold=CORRECTNESS_THRESHOLD,
        labeled_answer_count=len(labeled_answers),
        gates=tuple(_gate_calibration(gate, labeled_answers) for gate in get_args(GateName)),
        signals=tuple(signals),
    )
