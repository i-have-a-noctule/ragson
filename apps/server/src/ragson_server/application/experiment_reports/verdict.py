from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

from ragson_sdk.evaluation.aggregation import summarize
from ragson_sdk.evaluation.schemas import MetricSummary, StrategyScorecard
from ragson_server.application.experiment_reports.run_quality import (
    is_finished,
    is_right_answer,
    is_wrong_answer,
    quality_of,
)
from ragson_server.application.experiment_reports.schemas import (
    BalanceWeights,
    ContenderOutcome,
    ContenderPair,
    ScoringRule,
    Verdict,
)
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
    RunStatus,
)

BALANCE_WEIGHTS = BalanceWeights(quality=0.5, speed=0.25, cost=0.25)
MINIMUM_CONTENDERS_FOR_BALANCE = 2
FULL_SCALE = 1.0
NO_QUALITY_RANK = -1.0
UNSCORED_QUALITY = 0.0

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
            random_seed=experiment.execution_tuning.random_seed,
        )
        for position, contender in enumerate(experiment.contenders)
    ]
    rows = sorted(outcomes, key=lambda outcome: -_rank_quality(outcome))
    leader = rows[0] if rows and rows[0].quality is not None else None
    runner_up = rows[1] if len(rows) > 1 and rows[1].quality is not None else None
    too_close_to_call = (
        ContenderPair(
            first_contender_id=leader.contender_id, second_contender_id=runner_up.contender_id
        )
        if leader is not None and runner_up is not None and _intervals_overlap(leader, runner_up)
        else None
    )
    best = None if too_close_to_call else leader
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
        too_close_to_call=too_close_to_call,
        baseline_contender_id=_id_of(baseline),
        fastest_contender_id=_id_of(
            _extreme_of(outcomes, lambda outcome: outcome.latency_ms, direction="lowest")
        ),
        cheapest_contender_id=_id_of(
            _extreme_of(outcomes, lambda outcome: outcome.cost_usd, direction="lowest")
        ),
        balanced_contender_id=_id_of(_balanced_of(outcomes)),
    )


def _intervals_overlap(leader: ContenderOutcome, runner_up: ContenderOutcome) -> bool:
    if leader.quality_confidence_low is None or runner_up.quality_confidence_high is None:
        return False
    return leader.quality_confidence_low <= runner_up.quality_confidence_high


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
    random_seed: int,
) -> ContenderOutcome:
    finished_runs = [
        run
        for case_result in cases
        for run in case_result.runs
        if run.contender_id == contender.contender_id and is_finished(run)
    ]
    qualities = [quality_of(run, rule) for run in finished_runs]
    answers = [run.result for run in finished_runs if run.result is not None]
    fallback_runs = sum(1 for answer in answers if answer.fallbacks)
    # A reranker that failed on every answer ranked nothing: its quality is the retriever's.
    is_every_answer_a_fallback = bool(answers) and fallback_runs == len(answers)
    summary = (
        _quality_summary(qualities, random_seed=random_seed)
        if is_ranked and not is_every_answer_a_fallback
        else None
    )
    return ContenderOutcome(
        contender_id=contender.contender_id,
        number=number,
        quality=summary.mean if summary else None,
        quality_confidence_low=summary.confidence_interval_low if summary else None,
        quality_confidence_high=summary.confidence_interval_high if summary else None,
        right_answers=sum(1 for run in finished_runs if is_right_answer(run, rule)),
        wrong_answers=sum(1 for run in finished_runs if is_wrong_answer(run, rule)),
        question_count=len(cases),
        failed_runs=sum(1 for run in finished_runs if run.status == RunStatus.FAILED),
        unscored=sum(1 for quality in qualities if quality is None),
        fallback_runs=fallback_runs,
        latency_ms=_scorecard_mean(scorecard, "latency_ms"),
        cost_usd=_scorecard_mean(scorecard, "cost_usd"),
    )


def _quality_summary(
    qualities: Sequence[float | None], *, random_seed: int
) -> MetricSummary | None:
    """A failed run and an answer without a score count as wrong, as they do in a duel."""
    if not qualities:
        return None
    return summarize(
        [UNSCORED_QUALITY if quality is None else quality for quality in qualities],
        random_seed=random_seed,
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
    quality_scale = _scaled(outcomes, lambda outcome: outcome.quality, direction="higher")
    # A balance that leaves quality out would crown the fastest or the cheapest instead.
    if quality_scale is None:
        return None
    weighted_scales = [(BALANCE_WEIGHTS.quality, quality_scale)] + [
        (weight, scale)
        for weight, scale in (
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
    return _extreme_of(
        outcomes,
        lambda outcome: sum(weight * scale(outcome) for weight, scale in weighted_scales),
        direction="highest",
    )
