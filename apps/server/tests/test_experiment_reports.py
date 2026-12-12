from datetime import UTC, datetime
from typing import Literal

import pytest

from ragson_sdk.core.schemas import TokenUsage
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    EvaluationCase,
    MetricSummary,
    ScorecardMetric,
    StrategyScorecard,
)
from ragson_sdk.strategies.schemas import RAGResult, StrategyParameterSet
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.experiment_reports.errors import (
    SelfDuelError,
    UnknownContenderError,
)
from ragson_server.application.experiment_reports.frontier import (
    dominated_points,
    frontier_steps,
    quality_frontier,
)
from ragson_server.application.experiment_reports.run_quality import is_right_answer, quality_of
from ragson_server.application.experiment_reports.schemas import (
    CaseReason,
    FrontierPoint,
    PriceAxis,
    ScoringRule,
    TieBreak,
)
from ragson_server.application.experiment_reports.service import (
    build_duel_report,
    build_experiment_report,
)
from ragson_server.application.experiment_reports.tournament import (
    closest_rivalry,
    duel,
    rivalries,
    share_decided_by_answer,
    standings,
)
from ragson_server.application.experiment_reports.verdict import verdict_of
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
    RunStatus,
    StrategyRun,
)
from ragson_server.application.providers.role_schemas import ProviderSelections

RunAnswer = bool | Literal["failed", "pending"]
JUDGE = ScoringRule.JUDGE
LATENCY = TieBreak.LATENCY


def _result(latency_ms: float, cost_usd: float | None) -> RAGResult:
    return RAGResult(
        strategy="simple",
        query="q",
        knowledge_base_ids=("docs",),
        answer="",
        chunks=(),
        trace=(),
        token_usage=TokenUsage(model_calls=1, cost_usd=cost_usd),
        latency_ms=latency_ms,
        model="gpt",
        created_at=datetime(2026, 12, 1, tzinfo=UTC),
    )


def _evaluation(correctness: float | None, *, passed: bool = True) -> AnswerEvaluation:
    return AnswerEvaluation(
        passed=passed,
        gates=(),
        reference_metrics={"correctness_probability": correctness},
    )


def _run(
    contender_id: str,
    answer: RunAnswer,
    latency_ms: float = 100,
    cost_usd: float | None = 0.001,
) -> StrategyRun:
    is_answered = isinstance(answer, bool)
    status = {"failed": RunStatus.FAILED, "pending": RunStatus.RUNNING}.get(
        str(answer), RunStatus.DONE
    )
    return StrategyRun(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        status=status,
        result=_result(latency_ms, cost_usd) if is_answered else None,
        evaluation=_evaluation(0.9 if answer is True else 0.1, passed=answer is True)
        if is_answered
        else None,
    )


def _judged(
    contender_id: str, correctness: float | None, latency_ms: float = 100, *, passed: bool = True
) -> StrategyRun:
    return _run(contender_id, passed, latency_ms).model_copy(
        update={"evaluation": _evaluation(correctness, passed=passed)}
    )


def _case(
    case_id: str, runs: list[StrategyRun], category: str | None = None
) -> EvaluationCaseResult:
    return EvaluationCaseResult(
        case=EvaluationCase(case_id=case_id, question=f"Question {case_id}", expected_answer="x"),
        category=category,
        runs=runs,
    )


def _contender(contender_id: str) -> Contender:
    return Contender(
        contender_id=contender_id,
        name=contender_id,
        strategy="simple",
        index_id="default",
        parameters=StrategyParameterSet(),
        provider_selections=ProviderSelections(),
    )


def _summary(mean: float) -> MetricSummary:
    return MetricSummary(
        mean=mean, confidence_interval_low=mean, confidence_interval_high=mean, sample_count=2
    )


def _scorecard(
    contender_id: str, correctness: float, latency_ms: float, cost_usd: float | None
) -> StrategyScorecard:
    metrics: dict[ScorecardMetric, MetricSummary] = {
        "correctness_probability": _summary(correctness),
        "latency_ms": _summary(latency_ms),
    }
    if cost_usd is not None:
        metrics["cost_usd"] = _summary(cost_usd)
    return StrategyScorecard(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        metrics=metrics,
    )


def _experiment(
    contender_ids: list[str],
    cases: list[EvaluationCaseResult],
    scorecards: list[StrategyScorecard] | None = None,
    *,
    judge: bool = True,
) -> Experiment:
    return Experiment(
        experiment_id="experiment-1",
        name="Tournament",
        testset_id="testset-1",
        testset_name="Testset",
        knowledge_base_id="docs",
        contenders=[_contender(contender_id) for contender_id in contender_ids],
        provider_selections=ProviderSelections(),
        execution_tuning=ExecutionTuning(
            request_timeout_seconds=30, provider_max_attempts=1, random_seed=7
        ),
        baseline_contender_id=contender_ids[0],
        correctness_judge_configured=judge,
        cases=cases,
        status=JobStatus.COMPLETED,
        scorecards=scorecards or [],
    )


TOURNAMENT_CASES = [
    _case("1", [_run("a", True, 300), _run("b", False, 100), _run("c", True, 900)]),
    _case("2", [_run("a", True, 200), _run("b", True, 400), _run("c", True, 200)]),
    _case("3", [_run("a", False), _run("b", "failed"), _run("c", "pending")]),
]


def test_a_right_answer_beats_a_wrong_one_and_a_tie_goes_to_the_faster() -> None:
    a_against_b = duel(TOURNAMENT_CASES, "a", "b", tie_break=LATENCY, rule=JUDGE)

    assert [(outcome.case_id, outcome.reason) for outcome in a_against_b.cases] == [
        ("1", CaseReason.ANSWER),
        ("2", CaseReason.LATENCY),
        ("3", CaseReason.ANSWER),
    ]
    assert all(outcome.winner == "first" for outcome in a_against_b.cases)
    assert a_against_b.shared == 3
    assert a_against_b.win_rate == 1


def test_two_scores_closer_than_the_quality_margin_go_to_the_tie_break() -> None:
    close_cases = [
        _case("1", [_judged("a", 0.92, 500), _judged("b", 0.85, 100)]),
        _case("2", [_judged("a", 0.92, 500), _judged("b", 0.8, 100)]),
    ]

    outcomes = duel(close_cases, "a", "b", tie_break=LATENCY, rule=JUDGE).cases

    assert [(outcome.winner, outcome.reason) for outcome in outcomes] == [
        ("second", CaseReason.LATENCY),
        ("first", CaseReason.ANSWER),
    ]


def test_a_case_the_judge_could_not_score_leaves_the_win_rate() -> None:
    mixed_cases = [
        _case("1", [_judged("a", 0.9), _judged("b", 0.1)]),
        _case("2", [_judged("a", 0.9), _judged("b", 0.1)]),
        _case("3", [_judged("a", 0.1), _judged("b", 0.9)]),
        _case("4", [_judged("a", 0.1), _judged("b", 0.9)]),
        _case("5", [_judged("a", 0.9), _judged("b", None)]),
    ]

    result = duel(mixed_cases, "a", "b", tie_break=LATENCY, rule=JUDGE)

    assert [outcome.case_id for outcome in result.cases if outcome.winner == "not_judged"] == ["5"]
    assert result.shared == 4
    assert result.win_rate == 0.5


def test_an_unfinished_run_leaves_its_case_out_and_equal_values_are_even() -> None:
    a_against_c = duel(TOURNAMENT_CASES, "a", "c", tie_break=LATENCY, rule=JUDGE)

    assert a_against_c.shared == 2
    assert [(outcome.case_id, outcome.winner) for outcome in a_against_c.cases] == [
        ("1", "first"),
        ("2", "even"),
    ]
    assert a_against_c.win_rate == pytest.approx(0.75)


def test_the_cost_tie_break_treats_an_unreported_cost_as_the_highest() -> None:
    cost_cases = [_case("1", [_run("a", True, 100, None), _run("b", True, 100, 0.01)])]

    outcome = duel(cost_cases, "a", "b", tie_break=TieBreak.COST, rule=JUDGE).cases[0]

    assert (outcome.winner, outcome.reason) == ("second", CaseReason.COST)


def test_the_quality_of_a_run_reads_the_judge_or_the_checks_without_a_judge() -> None:
    assert quality_of(_run("a", "failed"), JUDGE) == 0
    assert quality_of(_judged("a", 0.7), JUDGE) == 0.7
    assert quality_of(_judged("a", None), JUDGE) is None
    assert quality_of(_judged("a", None, passed=False), ScoringRule.GATES) == 0
    assert quality_of(_judged("a", None, passed=True), ScoringRule.GATES) == 1
    assert not is_right_answer(_run("a", "failed"))
    assert is_right_answer(_run("a", True))


def test_standings_rank_by_opponents_beaten_then_the_average_win_rate() -> None:
    contenders = [_contender("a"), _contender("b"), _contender("c")]

    ranking = standings(contenders, TOURNAMENT_CASES, tie_break=LATENCY, rule=JUDGE)
    pairings = rivalries(contenders, TOURNAMENT_CASES, tie_break=LATENCY, rule=JUDGE)

    assert [(row.number, row.beaten, row.lost, row.played) for row in ranking] == [
        (1, 2, 0, 2),
        (3, 1, 1, 2),
        (2, 0, 2, 2),
    ]
    assert len(pairings) == 3
    closest = closest_rivalry(pairings)
    assert closest is not None
    assert closest.second_contender_id == "c"
    share = share_decided_by_answer(pairings)
    assert share is not None and share > 0


VERDICT_CASES = [
    _case("1", [_judged("simple", 0.9), _judged("agentic", 0.9), _judged("hybrid", 0.9)]),
    _case("2", [_judged("simple", 0.1), _judged("agentic", 0.8), _judged("hybrid", 0.6)]),
]
VERDICT_CONTENDERS = ["simple", "agentic", "hybrid"]


def test_the_verdict_ranks_contenders_by_quality_and_names_the_leaders() -> None:
    experiment = _experiment(
        VERDICT_CONTENDERS,
        VERDICT_CASES,
        [
            _scorecard("simple", 0.5, 1000, 0.001),
            _scorecard("agentic", 0.85, 8000, 0.02),
            _scorecard("hybrid", 0.75, 1500, 0.002),
        ],
    )

    verdict = verdict_of(experiment, rule=JUDGE)

    assert [row.contender_id for row in verdict.rows] == ["agentic", "hybrid", "simple"]
    assert verdict.best_contender_id == "agentic"
    assert verdict.baseline_contender_id == "simple"
    assert verdict.fastest_contender_id == "simple"
    assert verdict.cheapest_contender_id == "simple"
    assert verdict.balanced_contender_id == "hybrid"
    top = verdict.rows[0]
    assert (top.number, top.right_answers, top.question_count) == (2, 2, 2)


def test_the_balance_leaves_out_cost_when_a_contender_reports_none() -> None:
    experiment = _experiment(
        VERDICT_CONTENDERS,
        VERDICT_CASES,
        [
            _scorecard("simple", 0.5, 1000, None),
            _scorecard("agentic", 0.85, 1100, 0.02),
            _scorecard("hybrid", 0.75, 1500, 0.002),
        ],
    )

    verdict = verdict_of(experiment, rule=JUDGE)

    assert verdict.cheapest_contender_id == "hybrid"
    assert verdict.balanced_contender_id == "agentic"


def test_without_a_judge_quality_is_the_share_of_answers_that_passed() -> None:
    experiment = _experiment(
        ["simple"],
        [
            _case("1", [_judged("simple", None, passed=True)]),
            _case("2", [_judged("simple", None, passed=False)]),
        ],
        judge=False,
    )

    verdict = verdict_of(experiment, rule=ScoringRule.GATES)

    assert verdict.rows[0].quality == 0.5
    assert verdict.balanced_contender_id is None
    assert verdict.baseline_contender_id == "simple"


def _point(contender_id: str, price: float, quality: float) -> FrontierPoint:
    return FrontierPoint(contender_id=contender_id, price=price, quality=quality)


def test_the_frontier_keeps_each_point_that_adds_quality_for_its_price() -> None:
    points = [
        _point("agentic", 9, 0.85),
        _point("rerank", 4, 0.65),
        _point("simple", 1, 0.6),
        _point("hybrid", 2, 0.7),
    ]

    frontier = quality_frontier(points)
    dominated = dominated_points(points, frontier)

    assert [point.contender_id for point in frontier] == ["simple", "hybrid", "agentic"]
    assert [(point.contender_id, point.by_contender_id) for point in dominated] == [
        ("rerank", "hybrid")
    ]


def test_each_frontier_step_gives_its_gain_in_points_and_its_price_per_point() -> None:
    (step,) = frontier_steps([_point("a", 1, 0.6), _point("b", 3, 0.7)])

    assert step.quality_gain_points == pytest.approx(10)
    assert step.extra_price == 2
    assert step.price_per_point == pytest.approx(0.2)
    assert frontier_steps([_point("a", 1, 0.6)]) == ()


def test_the_report_gathers_progress_frontiers_and_category_win_rates() -> None:
    cases = [
        _case("1", [_judged("a", 0.9), _judged("b", 0.1)], category="billing"),
        _case("2", [_judged("a", 0.1), _judged("b", 0.9)], category="returns"),
        _case("3", [_run("a", "failed"), _run("b", "pending")], category="returns"),
    ]
    experiment = _experiment(
        ["a", "b"],
        cases,
        [_scorecard("a", 0.5, 100, None), _scorecard("b", 0.5, 200, None)],
    )

    report = build_experiment_report(experiment, tie_break=LATENCY)

    assert (report.progress.total_runs, report.progress.finished_runs) == (6, 5)
    assert report.progress.failed_runs == 1
    assert report.default_price_axis == PriceAxis.LATENCY
    assert report.frontiers.cost.missing_contender_ids == ("a", "b")
    assert report.frontiers.latency.frontier_contender_ids == ("a",)
    assert [(rates.category, rates.win_rates) for rates in report.category_win_rates] == [
        ("billing", {"a": 1.0, "b": 0.0}),
        ("returns", {"b": 1.0, "a": 0.0}),
    ]


def test_a_duel_needs_two_different_contenders_of_the_experiment() -> None:
    experiment = _experiment(["a", "b"], TOURNAMENT_CASES)

    with pytest.raises(SelfDuelError):
        build_duel_report(
            experiment, first_contender_id="a", second_contender_id="a", tie_break=LATENCY
        )
    with pytest.raises(UnknownContenderError):
        build_duel_report(
            experiment, first_contender_id="a", second_contender_id="z", tie_break=LATENCY
        )
