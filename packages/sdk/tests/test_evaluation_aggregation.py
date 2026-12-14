import random

import pytest

from ragson_sdk.core.schemas import LatencyComponent
from ragson_sdk.evaluation.aggregation import (
    area_under_roc_curve,
    best_youden_threshold,
    build_calibration,
    build_scorecards,
    summarize,
)
from ragson_sdk.evaluation.schemas import AnswerEvaluation, GateResult, ScoredAnswer

RANDOM_SEED = 20261016


def make_scored_answer(
    case_id: str,
    strategy: str,
    *,
    correctness: float | None,
    hallucinated_fraction: float,
    detector_failed: bool,
    contender_id: str | None = None,
    latency_ms: float = 100.0,
    latency_breakdown: dict[LatencyComponent, float] | None = None,
    cost_usd: float | None = None,
    category: str | None = None,
) -> ScoredAnswer:
    gate = GateResult(
        name="hallucination_detector", status="failed" if detector_failed else "passed"
    )
    evaluation = AnswerEvaluation(
        passed=not detector_failed,
        gates=[gate],
        reference_free_metrics={"hallucinated_character_fraction": hallucinated_fraction},
        reference_metrics={"correctness_probability": correctness},
    )
    return ScoredAnswer(
        case_id=case_id,
        contender_id=contender_id or strategy,
        strategy=strategy,
        index_id="default",
        evaluation=evaluation,
        latency_ms=latency_ms,
        total_tokens=50,
        cost_usd=cost_usd,
        latency_breakdown=latency_breakdown or {},
        category=category,
    )


def test_summarize_is_deterministic_and_brackets_the_mean():
    values = [0.0, 1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 0.0]

    first_summary = summarize(values, random_seed=RANDOM_SEED)
    second_summary = summarize(values, random_seed=RANDOM_SEED)

    assert first_summary == second_summary
    assert first_summary.mean == pytest.approx(0.625)
    assert first_summary.confidence_interval_low <= first_summary.mean
    assert first_summary.mean <= first_summary.confidence_interval_high
    assert first_summary.sample_count == len(values)


def test_area_under_roc_curve_and_youden_threshold_on_separable_scores():
    assert area_under_roc_curve([0.9, 0.8], [0.1, 0.2]) == 1.0
    assert area_under_roc_curve([0.5], [0.5]) == 0.5
    assert best_youden_threshold([0.9, 0.8], [0.1, 0.2]) == 0.8


def _pairwise_area_under_roc_curve(positives: list[float], negatives: list[float]) -> float:
    wins = sum(
        1.0 if positive > negative else 0.5 if positive == negative else 0.0
        for positive in positives
        for negative in negatives
    )
    return wins / (len(positives) * len(negatives))


def _exhaustive_youden_threshold(positives: list[float], negatives: list[float]) -> float:
    def youden(threshold: float) -> float:
        return sum(score >= threshold for score in positives) / len(positives) - sum(
            score >= threshold for score in negatives
        ) / len(negatives)

    return max(sorted(set(positives) | set(negatives)), key=youden)


def test_the_rank_auc_and_the_sweep_threshold_match_the_pairwise_definitions_with_ties():
    generator = random.Random(RANDOM_SEED)
    for _ in range(200):
        positives = [
            generator.choice([0.0, 0.1, 0.5, 0.7, 1.0]) for _ in range(generator.randint(1, 12))
        ]
        negatives = [
            generator.choice([0.0, 0.2, 0.5, 0.9, 1.0]) for _ in range(generator.randint(1, 12))
        ]

        assert area_under_roc_curve(positives, negatives) == _pairwise_area_under_roc_curve(
            positives, negatives
        )
        assert best_youden_threshold(positives, negatives) == _exhaustive_youden_threshold(
            positives, negatives
        )


def test_an_unevaluated_answer_counts_in_latency_and_cost_but_not_in_quality():
    judged = make_scored_answer(
        "q1",
        "simple",
        correctness=1.0,
        hallucinated_fraction=0.0,
        detector_failed=False,
        latency_ms=100.0,
        cost_usd=0.002,
    )
    unjudged = judged.model_copy(
        update={"case_id": "q2", "evaluation": None, "latency_ms": 300.0, "cost_usd": 0.004}
    )

    [scorecard] = build_scorecards(
        [judged, unjudged], "simple", run_counts={"simple": 2}, random_seed=RANDOM_SEED
    )

    assert scorecard.metrics["latency_ms"].mean == 200.0
    assert scorecard.metrics["cost_usd"].mean == pytest.approx(0.003)
    assert scorecard.metrics["correctness_probability"].sample_count == 1
    assert scorecard.metrics["gate_pass_rate"].sample_count == 1
    assert build_calibration([unjudged]) is None


def test_the_scorecard_counts_the_answers_whose_rerank_fell_back():
    answers = [
        make_scored_answer(
            f"q{number}",
            "simple",
            correctness=1.0,
            hallucinated_fraction=0.0,
            detector_failed=False,
        ).model_copy(update={"used_fallback": number < 2})
        for number in range(3)
    ]

    [scorecard] = build_scorecards(
        answers, "simple", run_counts={"simple": 3}, random_seed=RANDOM_SEED
    )

    assert scorecard.fallback_runs == 2


def test_scorecards_report_paired_difference_against_baseline():
    scored_answers = [
        make_scored_answer(
            "c1", "simple", correctness=1.0, hallucinated_fraction=0.0, detector_failed=False
        ),
        make_scored_answer(
            "c2", "simple", correctness=0.0, hallucinated_fraction=0.4, detector_failed=True
        ),
        make_scored_answer(
            "c1", "agentic", correctness=1.0, hallucinated_fraction=0.0, detector_failed=False
        ),
        make_scored_answer(
            "c2", "agentic", correctness=1.0, hallucinated_fraction=0.0, detector_failed=False
        ),
    ]

    simple_card, agentic_card = build_scorecards(
        scored_answers,
        baseline_contender_id="simple",
        run_counts={"simple": 2, "agentic": 2},
        random_seed=RANDOM_SEED,
    )

    assert simple_card.contender_id == "simple"
    assert simple_card.strategy == "simple"
    assert simple_card.difference_from_baseline == {}
    assert simple_card.metrics["gate_pass_rate"].mean == 0.5
    assert agentic_card.metrics["correctness_probability"].mean == 1.0
    assert agentic_card.difference_from_baseline["correctness_probability"].mean == 0.5
    assert agentic_card.difference_from_baseline[
        "hallucinated_character_fraction"
    ].mean == pytest.approx(-0.2)


def test_scorecards_separate_contenders_that_share_a_strategy():
    scored_answers = [
        make_scored_answer(
            "c1",
            "simple",
            correctness=0.0,
            hallucinated_fraction=0.0,
            detector_failed=False,
            contender_id="top-k-3",
        ),
        make_scored_answer(
            "c2",
            "simple",
            correctness=0.0,
            hallucinated_fraction=0.0,
            detector_failed=False,
            contender_id="top-k-3",
        ),
        make_scored_answer(
            "c1",
            "simple",
            correctness=1.0,
            hallucinated_fraction=0.0,
            detector_failed=False,
            contender_id="top-k-8",
        ),
        make_scored_answer(
            "c2",
            "simple",
            correctness=1.0,
            hallucinated_fraction=0.0,
            detector_failed=False,
            contender_id="top-k-8",
        ),
    ]

    baseline_card, swept_card = build_scorecards(
        scored_answers,
        baseline_contender_id="top-k-3",
        run_counts={"top-k-3": 2, "top-k-8": 2},
        random_seed=RANDOM_SEED,
    )

    assert (baseline_card.contender_id, swept_card.contender_id) == ("top-k-3", "top-k-8")
    assert baseline_card.strategy == swept_card.strategy == "simple"
    assert baseline_card.difference_from_baseline == {}
    assert swept_card.difference_from_baseline["correctness_probability"].mean == 1.0


def test_calibration_counts_gate_outcomes_and_scores_signals_against_correctness():
    scored_answers = [
        make_scored_answer(
            "c1", "simple", correctness=1.0, hallucinated_fraction=0.0, detector_failed=False
        ),
        make_scored_answer(
            "c2", "simple", correctness=0.0, hallucinated_fraction=0.4, detector_failed=True
        ),
        make_scored_answer(
            "c3", "simple", correctness=0.0, hallucinated_fraction=0.0, detector_failed=False
        ),
        make_scored_answer(
            "c4", "simple", correctness=None, hallucinated_fraction=0.9, detector_failed=True
        ),
    ]

    calibration = build_calibration(scored_answers)

    assert calibration.labeled_answer_count == 3
    detector_gate = next(
        gate for gate in calibration.gates if gate.gate == "hallucination_detector"
    )
    assert (
        detector_gate.failed_and_incorrect,
        detector_gate.failed_but_correct,
        detector_gate.passed_but_incorrect,
        detector_gate.passed_and_correct,
    ) == (1, 0, 1, 1)
    (signal,) = calibration.signals
    assert signal.metric == "hallucinated_character_fraction"
    assert signal.area_under_roc_curve == 0.75
    assert signal.best_threshold == 0.4


def test_calibration_is_absent_without_correctness_labels():
    scored_answers = [
        make_scored_answer(
            "c1", "simple", correctness=None, hallucinated_fraction=0.0, detector_failed=False
        )
    ]

    assert build_calibration(scored_answers) is None


def plain_answer(case_id: str, **details: object) -> ScoredAnswer:
    return make_scored_answer(
        case_id,
        "simple",
        correctness=1.0,
        hallucinated_fraction=0.0,
        detector_failed=False,
        **details,
    )


def test_summarize_reports_interpolated_percentiles():
    summary = summarize([10.0, 20.0, 30.0, 40.0], random_seed=RANDOM_SEED)
    single = summarize([7.0], random_seed=RANDOM_SEED)

    assert summary.percentile_50 == pytest.approx(25.0)
    assert summary.percentile_90 == pytest.approx(37.0)
    assert summary.percentile_99 == pytest.approx(39.7)
    assert single.percentile_50 == single.percentile_90 == single.percentile_99 == 7.0


def test_scorecards_report_coverage_cost_stages_and_categories():
    scored_answers = [
        plain_answer(
            "c1",
            latency_ms=100.0,
            latency_breakdown={"answer_generation": 60.0},
            cost_usd=0.002,
            category="policies",
        ),
        plain_answer("c2", latency_ms=50.0, category="policies"),
        plain_answer("c3", category="benefits"),
        plain_answer("c4"),
    ]

    (scorecard,) = build_scorecards(
        scored_answers,
        baseline_contender_id="simple",
        run_counts={"simple": 5},
        random_seed=RANDOM_SEED,
    )

    assert scorecard.metrics["latency_ms"].sample_count == 4
    assert scorecard.metrics["latency_ms"].total_count == 5
    assert scorecard.metrics["cost_usd"].sample_count == 1
    assert scorecard.metrics["cost_usd"].mean == pytest.approx(0.002)
    assert scorecard.stage_latency["answer_generation"].mean == 15.0
    assert scorecard.stage_latency["answer_generation"].sample_count == 4
    assert scorecard.stage_latency["unattributed"].mean == (40.0 + 50.0 + 100.0 + 100.0) / 4
    stage_mean_sum = sum(summary.mean for summary in scorecard.stage_latency.values())
    assert stage_mean_sum == pytest.approx(scorecard.metrics["latency_ms"].mean)
    assert set(scorecard.by_category) == {"policies", "benefits"}
    assert scorecard.by_category["policies"]["latency_ms"].sample_count == 2
    assert scorecard.by_category["benefits"]["latency_ms"].sample_count == 1
