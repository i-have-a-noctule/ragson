from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

from ragson_sdk.evaluation.schemas import StrategyScorecard
from ragson_server.application.experiment_reports.run_quality import is_finished, is_right_answer
from ragson_server.application.experiment_reports.schemas import (
    BalanceWeights,
    ContenderOutcome,
    ScoringRule,
    Verdict,
)
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
)

BALANCE_WEIGHTS = BalanceWeights(quality=0.5, speed=0.25, cost=0.25)
MINIMUM_CONTENDERS_FOR_BALANCE = 2
FULL_SCALE = 1.0
NO_QUALITY_RANK = -1.0

Measure = Callable[[ContenderOutcome], float | None]


def verdict_of(experiment: Experiment, *, rule: ScoringRule) -> Verdict:
    # The contenders of a cancelled experiment answered different questions until a re-score ranks
    # the answers they have.
    is_ranked = experiment.status is not JobStatus.CANCELLED or bool(experiment.scorecards)
    scorecards = {scorecard.contender_id: scorecard for scorecard in experiment.scorecards}
    outcomes = [
        _outcome_of(
            contender,
            number=position + 1,
            cases=experiment.cases,
            scorecard=scorecards.get(contender.contender_id),
            rule=rule,
            is_ranked=is_ranked,
        )
        for position, contender in enumerate(experiment.contenders)
    ]
    rows = sorted(outcomes, key=lambda outcome: -_rank_quality(outcome))
    best = rows[0] if rows and rows[0].quality is not None else None
    baseline = next(
        (
            outcome
            for outcome in outcomes
            if outcome.contender_id == experiment.baseline_contender_id
        ),
        outcomes[0] if outcomes else None,
    )
    return Verdict(
        balance_weights=BALANCE_WEIGHTS,
        rows=tuple(rows),
        best_contender_id=_id_of(best),
        baseline_contender_id=_id_of(baseline),
        fastest_contender_id=_id_of(
            _extreme_of(outcomes, lambda outcome: outcome.latency_ms, direction="lowest")
        ),
        cheapest_contender_id=_id_of(
            _extreme_of(outcomes, lambda outcome: outcome.cost_usd, direction="lowest")
        ),
        balanced_contender_id=_id_of(_balanced_of(outcomes)),
    )


def _rank_quality(outcome: ContenderOutcome) -> float:
    return NO_QUALITY_RANK if outcome.quality is None else outcome.quality


def _id_of(outcome: ContenderOutcome | None) -> str | None:
    return outcome.contender_id if outcome is not None else None


def _outcome_of(
    contender: Contender,
    *,
    number: int,
    cases: Sequence[EvaluationCaseResult],
    scorecard: StrategyScorecard | None,
    rule: ScoringRule,
    is_ranked: bool,
) -> ContenderOutcome:
    finished_runs = [
        run
        for case_result in cases
        for run in case_result.runs
        if run.contender_id == contender.contender_id and is_finished(run)
    ]
    right_answers = sum(1 for run in finished_runs if is_right_answer(run))
    passed_share = right_answers / len(finished_runs) if finished_runs else None
    judged_quality = _scorecard_mean(scorecard, "correctness_probability")
    quality = judged_quality if rule == ScoringRule.JUDGE else passed_share
    return ContenderOutcome(
        contender_id=contender.contender_id,
        number=number,
        quality=quality if is_ranked else None,
        right_answers=right_answers,
        question_count=len(cases),
        latency_ms=_scorecard_mean(scorecard, "latency_ms"),
        cost_usd=_scorecard_mean(scorecard, "cost_usd"),
    )


def _scorecard_mean(
    scorecard: StrategyScorecard | None,
    metric: Literal["correctness_probability", "latency_ms", "cost_usd"],
) -> float | None:
    if scorecard is None:
        return None
    summary = scorecard.metrics.get(metric)
    return summary.mean if summary is not None else None


def _extreme_of(
    outcomes: Sequence[ContenderOutcome],
    measure: Measure,
    *,
    direction: Literal["highest", "lowest"],
) -> ContenderOutcome | None:
    sign = 1 if direction == "highest" else -1
    extreme: ContenderOutcome | None = None
    extreme_value: float | None = None
    for outcome in outcomes:
        candidate_value = measure(outcome)
        if candidate_value is None:
            continue
        if extreme_value is None or sign * candidate_value > sign * extreme_value:
            extreme = outcome
            extreme_value = candidate_value
    return extreme


@dataclass(frozen=True)
class _RangeScale:
    measure: Measure
    lowest: float
    highest: float
    higher_is_better: bool

    def __call__(self, outcome: ContenderOutcome) -> float:
        if self.highest == self.lowest:
            return FULL_SCALE
        measurement = self.measure(outcome)
        position = self.lowest if measurement is None else measurement
        share = (position - self.lowest) / (self.highest - self.lowest)
        return share if self.higher_is_better else FULL_SCALE - share


def _scaled(
    outcomes: Sequence[ContenderOutcome],
    measure: Measure,
    *,
    direction: Literal["higher", "lower"],
) -> _RangeScale | None:
    measured = [measure(outcome) for outcome in outcomes]
    known = [measurement for measurement in measured if measurement is not None]
    if len(known) != len(measured):
        return None
    return _RangeScale(
        measure=measure,
        lowest=min(known),
        highest=max(known),
        higher_is_better=direction == "higher",
    )


def _balanced_of(outcomes: Sequence[ContenderOutcome]) -> ContenderOutcome | None:
    if len(outcomes) < MINIMUM_CONTENDERS_FOR_BALANCE:
        return None
    weighted_scales = [
        (weight, scale)
        for weight, scale in (
            (
                BALANCE_WEIGHTS.quality,
                _scaled(outcomes, lambda outcome: outcome.quality, direction="higher"),
            ),
            (
                BALANCE_WEIGHTS.speed,
                _scaled(outcomes, lambda outcome: outcome.latency_ms, direction="lower"),
            ),
            (
                BALANCE_WEIGHTS.cost,
                _scaled(outcomes, lambda outcome: outcome.cost_usd, direction="lower"),
            ),
        )
        if scale is not None
    ]
    if not weighted_scales:
        return None
    return _extreme_of(
        outcomes,
        lambda outcome: sum(weight * scale(outcome) for weight, scale in weighted_scales),
        direction="highest",
    )
