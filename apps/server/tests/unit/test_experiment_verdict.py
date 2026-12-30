"""Who wins an experiment, and by how much.

Catches:
- a contender that wins only because it is the first one in the list
- a winner in a pairing that is too close to call
- a slower or dearer contender that wins a tie
- a failed run or an answer without a score that improves the quality of a contender
- a recommendation that another contender beats in both quality and price
"""

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.core.schemas import TokenUsage
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    EvaluationCase,
    MetricSummary,
    StrategyScorecard,
)
from ragson_sdk.strategies.schemas import RAGResult, StrategyParameterSet
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.experiment_reports.schemas import (
    CaseReason,
    CaseWinner,
    DuelReport,
    ExperimentReport,
    TieBreak,
)
from ragson_server.application.experiment_reports.service import (
    build_duel_report,
    build_experiment_report,
)
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
    RunStatus,
    StrategyRun,
)
from ragson_server.application.providers.role_schemas import ProviderSelections

FAILED = "failed"
Answer = tuple[float | None, float, float] | str


def run_of(contender_id: str, answer: Answer) -> StrategyRun:
    """An answer is its judge score, its seconds and its cost, or `FAILED`."""
    if isinstance(answer, str):
        return StrategyRun(
            contender_id=contender_id,
            strategy="simple",
            index_id="default",
            status=RunStatus.FAILED,
        )
    correctness, seconds, cost = answer
    return StrategyRun(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        status=RunStatus.DONE,
        result=RAGResult(
            strategy="simple",
            query="q",
            knowledge_base_ids=("shop",),
            answer="a",
            chunks=(),
            trace=(),
            token_usage=TokenUsage(cost_usd=cost),
            latency_ms=seconds * 1000,
            model="careful",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
        ),
        evaluation=AnswerEvaluation(
            passed=True, gates=(), reference_metrics={"correctness_probability": correctness}
        ),
    )


def experiment_of(answers: Mapping[str, Sequence[Answer]]) -> Experiment:
    contender_ids = list(answers)
    return Experiment(
        experiment_id="1",
        name="Refund questions",
        testset_id="1",
        testset_name="Refunds",
        knowledge_base_id="shop",
        contenders=[
            Contender(
                contender_id=contender_id,
                strategy="simple",
                index_id="default",
                parameters=StrategyParameterSet(),
                provider_selections=ProviderSelections(),
            )
            for contender_id in contender_ids
        ],
        provider_selections=ProviderSelections(),
        execution_tuning=ExecutionTuning(
            request_timeout_seconds=1, provider_max_attempts=1, random_seed=1
        ),
        baseline_contender_id=contender_ids[0],
        correctness_judge_configured=True,
        status=JobStatus.COMPLETED,
        cases=[
            EvaluationCaseResult(
                case=EvaluationCase(case_id=str(number), question="q", expected_answer="a"),
                runs=[run_of(name, answers[name][number]) for name in contender_ids],
            )
            for number in range(len(answers[contender_ids[0]]))
        ],
    )


def with_prices(experiment: Experiment, prices: dict[str, tuple[float, float]]) -> Experiment:
    """Gives each contender its mean seconds and its mean cost."""
    return experiment.model_copy(
        update={
            "scorecards": [
                StrategyScorecard(
                    contender_id=contender_id,
                    strategy="simple",
                    index_id="default",
                    metrics={"latency_ms": mean_of(seconds * 1000), "cost_usd": mean_of(cost)},
                )
                for contender_id, (seconds, cost) in prices.items()
            ]
        }
    )


def mean_of(value: float) -> MetricSummary:
    return MetricSummary(
        mean=value, confidence_interval_low=value, confidence_interval_high=value, sample_count=1
    )


def duel_of(first: Answer, second: Answer, tie_break: TieBreak = TieBreak.LATENCY) -> DuelReport:
    return build_duel_report(
        experiment_of({"first": [first], "second": [second]}),
        first_contender_id="first",
        second_contender_id="second",
        tie_break=tie_break,
    )


def report_of(answers: Mapping[str, Sequence[Answer]]) -> ExperimentReport:
    return build_experiment_report(experiment_of(answers), tie_break=TieBreak.LATENCY)


answers = st.just(FAILED) | st.tuples(
    st.none() | st.integers(0, 20).map(lambda score: score / 20),
    st.sampled_from([1.0, 1.0005, 2.0]),
    st.sampled_from([0.001, 0.002]),
)
rounds = st.lists(st.tuples(answers, answers), min_size=1, max_size=12)
MIRRORED = {
    CaseWinner.FIRST: CaseWinner.SECOND,
    CaseWinner.SECOND: CaseWinner.FIRST,
    CaseWinner.EVEN: CaseWinner.EVEN,
    CaseWinner.NOT_JUDGED: CaseWinner.NOT_JUDGED,
}


@given(pairs=rounds, tie_break=st.sampled_from(TieBreak))
def test_the_place_in_the_list_never_decides_a_winner(
    pairs: list[tuple[Answer, Answer]], tie_break: TieBreak
):
    experiment = experiment_of({"a": [a for a, _ in pairs], "b": [b for _, b in pairs]})

    forward = build_duel_report(
        experiment, first_contender_id="a", second_contender_id="b", tie_break=tie_break
    )
    backward = build_duel_report(
        experiment, first_contender_id="b", second_contender_id="a", tie_break=tie_break
    )

    assert [case.winner for case in backward.cases] == [
        MIRRORED[case.winner] for case in forward.cases
    ]
    assert forward.shared == backward.shared
    assert (forward.win_rate or 0) + (backward.win_rate or 0) == pytest.approx(
        1 if forward.shared else 0
    )


@pytest.mark.parametrize(
    ("first", "second", "winner", "reason"),
    [
        ((0.9, 9, 9), (0.8, 1, 1), CaseWinner.FIRST, CaseReason.ANSWER),
        ((0.89, 9, 9), (0.8, 1, 1), CaseWinner.SECOND, CaseReason.LATENCY),
        ((0.9, 1, 1), (0.9, 1, 1), CaseWinner.EVEN, CaseReason.EVEN),
        (FAILED, (0.2, 9, 9), CaseWinner.SECOND, CaseReason.ANSWER),
        (FAILED, FAILED, CaseWinner.NOT_JUDGED, CaseReason.NOT_JUDGED),
        ((None, 1, 1), (0.1, 9, 9), CaseWinner.NOT_JUDGED, CaseReason.NOT_JUDGED),
    ],
    ids=["clear-gap", "small-gap", "same", "one-failed", "both-failed", "no-score"],
)
def test_one_question_goes_to_the_better_answer_and_then_to_the_faster_one(
    first: Answer, second: Answer, winner: CaseWinner, reason: CaseReason
):
    case = duel_of(first, second).cases[0]

    assert (case.winner, case.reason) == (winner, reason)


def test_the_user_can_give_a_tie_to_the_cheaper_answer():
    slow_and_cheap, fast_and_dear = (0.9, 5.0, 0.001), (0.9, 1.0, 0.009)

    case = duel_of(slow_and_cheap, fast_and_dear, TieBreak.COST).cases[0]

    assert (case.winner, case.reason) == (CaseWinner.FIRST, CaseReason.COST)


@pytest.mark.parametrize(
    ("wins", "beaten", "lost"),
    [(11, 0, 0), (9, 0, 0), (12, 1, 0), (8, 0, 1)],
    ids=["55%", "45%", "60%", "40%"],
)
def test_a_pairing_from_45_to_55_percent_has_no_winner(wins: int, beaten: int, lost: int):
    right, wrong = (0.9, 1.0, 0.0), (0.1, 1.0, 0.0)

    report = report_of(
        {
            "first": [right] * wins + [wrong] * (20 - wins),
            "second": [wrong] * wins + [right] * (20 - wins),
        }
    )

    standings = {row.contender_id: (row.beaten, row.lost) for row in report.standings}
    assert standings == {"first": (beaten, lost), "second": (lost, beaten)}


def test_a_failed_run_and_an_answer_with_no_score_count_as_wrong():
    report = report_of({"careful": [(1.0, 1, 0), FAILED, (None, 1, 0), (1.0, 1, 0)]})

    outcome = report.verdict.rows[0]
    assert outcome.quality == 0.5
    assert (outcome.right_answers, outcome.wrong_answers) == (2, 0)
    assert (outcome.failed_runs, outcome.unscored) == (1, 1)


def test_a_clear_leader_is_the_best_and_a_close_one_is_not():
    clear = report_of({"weak": [(0.1, 1, 0)] * 10, "strong": [(0.9, 1, 0)] * 10}).verdict
    close = report_of(
        {"a": [(0.9, 1, 0), (0.2, 1, 0)] * 5, "b": [(0.2, 1, 0), (0.8, 1, 0)] * 5}
    ).verdict

    assert (clear.best_contender_id, clear.too_close_to_call) == ("strong", None)
    assert close.best_contender_id is None
    assert close.too_close_to_call is not None
    assert close.too_close_to_call.first_contender_id == "a"


def test_the_balance_picks_the_contender_that_gives_up_the_least():
    experiment = with_prices(
        experiment_of({"best": [(1.0, 1, 0)], "balanced": [(0.9, 1, 0)], "cheap": [(0.0, 1, 0)]}),
        {"best": (10, 0.010), "balanced": (2, 0.002), "cheap": (1, 0.001)},
    )

    verdict = build_experiment_report(experiment, tie_break=TieBreak.LATENCY).verdict

    assert verdict.balanced_contender_id == "balanced"
    assert (verdict.fastest_contender_id, verdict.cheapest_contender_id) == ("cheap", "cheap")


@given(offers=st.lists(st.tuples(st.integers(0, 5), st.integers(1, 5)), min_size=1, max_size=6))
def test_no_contender_on_the_price_chart_beats_one_on_the_frontier(offers: list[tuple[int, int]]):
    names = [f"c{number}" for number in range(len(offers))]
    experiment = with_prices(
        experiment_of(
            {name: [(quality / 5, 1, 0)] for name, (quality, _) in zip(names, offers, strict=True)}
        ),
        {name: (1.0, price) for name, (_, price) in zip(names, offers, strict=True)},
    )

    chart = build_experiment_report(experiment, tie_break=TieBreak.LATENCY).frontiers.cost

    points = {point.contender_id: point for point in chart.points}
    beaten = {
        name
        for name in names
        if any(
            (other.price <= points[name].price and other.quality > points[name].quality)
            or (other.price < points[name].price and other.quality >= points[name].quality)
            for other in chart.points
        )
    }
    assert beaten.isdisjoint(chart.frontier_contender_ids)
    assert beaten <= {point.contender_id for point in chart.dominated}
    assert len(chart.frontier_contender_ids) + len(chart.dominated) == len(names)


def test_a_step_up_the_frontier_shows_the_price_of_one_point():
    experiment = with_prices(
        experiment_of({"cheap": [(0.5, 1, 0)], "dear": [(0.75, 1, 0)]}),
        {"cheap": (1, 1.0), "dear": (1, 6.0)},
    )

    chart = build_experiment_report(experiment, tie_break=TieBreak.LATENCY).frontiers.cost

    step = chart.steps[0]
    assert (step.from_contender_id, step.to_contender_id) == ("cheap", "dear")
    assert (step.quality_gain_points, step.extra_price, step.price_per_point) == (25.0, 5.0, 0.2)
