import math
from collections.abc import Sequence
from itertools import combinations

from ragson_server.application.experiment_reports.run_quality import is_finished, quality_of
from ragson_server.application.experiment_reports.schemas import (
    CaseDecision,
    CaseOutcome,
    CaseReason,
    CaseWinner,
    CategoryWinRates,
    ContenderPair,
    DuelReport,
    EvenBand,
    RivalrySummary,
    ScoringRule,
    Standing,
    TieBreak,
)
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    RunStatus,
    StrategyRun,
)

QUALITY_MARGIN = 0.1
# A score gap is rounded first, so a gap of exactly the margin is not lost to float error.
QUALITY_GAP_DECIMAL_PLACES = 6
# 1 - 0.55 is a little under 0.45 in floating point, which is outside the even band.
WIN_RATE_DECIMAL_PLACES = 9
# A pairing whose win rate falls in this band is even: neither side beat the other.
EVEN_BAND = EvenBand(low=0.45, high=0.55)
EVEN_LATENCY_MS = 1.0
EVEN_COST_USD = 1e-7
EVEN_WIN_RATE = 0.5
FULL_WIN_RATE = 1.0
EVEN_CASE_SHARE = 0.5
NO_WIN_RATE_RANK = -1.0
UNREPORTED_TIE_VALUE = math.inf

TIE_BREAK_REASONS = {TieBreak.LATENCY: CaseReason.LATENCY, TieBreak.COST: CaseReason.COST}
EVEN_GAPS = {TieBreak.LATENCY: EVEN_LATENCY_MS, TieBreak.COST: EVEN_COST_USD}


def decide_case(
    first: StrategyRun, second: StrategyRun, *, tie_break: TieBreak, rule: ScoringRule
) -> CaseDecision:
    first_quality = quality_of(first, rule)
    second_quality = quality_of(second, rule)
    both_failed = first.status == RunStatus.FAILED and second.status == RunStatus.FAILED
    if first_quality is None or second_quality is None or both_failed:
        return CaseDecision(
            first_quality=first_quality,
            second_quality=second_quality,
            winner=CaseWinner.NOT_JUDGED,
            reason=CaseReason.NOT_JUDGED,
        )
    quality_gap = round(abs(first_quality - second_quality), QUALITY_GAP_DECIMAL_PLACES)
    is_quality_gap = quality_gap >= QUALITY_MARGIN
    if is_quality_gap:
        return CaseDecision(
            first_quality=first_quality,
            second_quality=second_quality,
            winner=CaseWinner.FIRST if first_quality > second_quality else CaseWinner.SECOND,
            reason=CaseReason.ANSWER,
        )
    first_tie_value = _tie_value_of(first, tie_break)
    second_tie_value = _tie_value_of(second, tie_break)
    is_even = first_tie_value == second_tie_value or (
        abs(first_tie_value - second_tie_value) < EVEN_GAPS[tie_break]
    )
    if is_even:
        return CaseDecision(
            first_quality=first_quality,
            second_quality=second_quality,
            winner=CaseWinner.EVEN,
            reason=CaseReason.EVEN,
        )
    return CaseDecision(
        first_quality=first_quality,
        second_quality=second_quality,
        winner=CaseWinner.FIRST if first_tie_value < second_tie_value else CaseWinner.SECOND,
        reason=TIE_BREAK_REASONS[tie_break],
    )


def _tie_value_of(run: StrategyRun, tie_break: TieBreak) -> float:
    if run.result is None:
        return UNREPORTED_TIE_VALUE
    tie_value = (
        run.result.latency_ms if tie_break == TieBreak.LATENCY else run.result.token_usage.cost_usd
    )
    return UNREPORTED_TIE_VALUE if tie_value is None else tie_value


def _run_of(case_result: EvaluationCaseResult, contender_id: str) -> StrategyRun | None:
    return next((run for run in case_result.runs if run.contender_id == contender_id), None)


def duel(
    cases: Sequence[EvaluationCaseResult],
    first_contender_id: str,
    second_contender_id: str,
    *,
    tie_break: TieBreak,
    rule: ScoringRule,
) -> DuelReport:
    outcomes: list[CaseOutcome] = []
    for case_result in cases:
        first = _run_of(case_result, first_contender_id)
        second = _run_of(case_result, second_contender_id)
        if first is None or second is None or not (is_finished(first) and is_finished(second)):
            continue
        decision = decide_case(first, second, tie_break=tie_break, rule=rule)
        outcomes.append(
            CaseOutcome(
                case_id=case_result.case.case_id,
                question=case_result.case.question,
                **decision.model_dump(),
            )
        )
    judged = [outcome for outcome in outcomes if outcome.winner != CaseWinner.NOT_JUDGED]
    first_wins = sum(1 for outcome in judged if outcome.winner == CaseWinner.FIRST)
    even = sum(1 for outcome in judged if outcome.winner == CaseWinner.EVEN)
    return DuelReport(
        first_contender_id=first_contender_id,
        second_contender_id=second_contender_id,
        tie_break=tie_break,
        shared=len(judged),
        win_rate=(first_wins + even * EVEN_CASE_SHARE) / len(judged) if judged else None,
        cases=tuple(outcomes),
    )


def standings(
    contenders: Sequence[Contender],
    cases: Sequence[EvaluationCaseResult],
    *,
    tie_break: TieBreak,
    rule: ScoringRule,
) -> tuple[Standing, ...]:
    pairings = _all_pairings(contenders, cases, tie_break=tie_break, rule=rule)
    return standings_from(contenders, pairings)


def standings_from(
    contenders: Sequence[Contender], pairings: Sequence[DuelReport]
) -> tuple[Standing, ...]:
    win_rates = _win_rates_by_contender(pairings)
    rows = [
        _standing_of(
            contender.contender_id, position + 1, win_rates.get(contender.contender_id, [])
        )
        for position, contender in enumerate(contenders)
    ]
    return tuple(sorted(rows, key=_standing_rank))


def _all_pairings(
    contenders: Sequence[Contender],
    cases: Sequence[EvaluationCaseResult],
    *,
    tie_break: TieBreak,
    rule: ScoringRule,
) -> tuple[DuelReport, ...]:
    return tuple(
        duel(cases, first.contender_id, second.contender_id, tie_break=tie_break, rule=rule)
        for first, second in combinations(contenders, 2)
    )


def _win_rates_by_contender(pairings: Sequence[DuelReport]) -> dict[str, list[float]]:
    win_rates: dict[str, list[float]] = {}
    for pairing in pairings:
        if pairing.win_rate is None:
            continue
        win_rates.setdefault(pairing.first_contender_id, []).append(pairing.win_rate)
        # Each pairing is decided once: the second side takes the rest, an even case half each.
        win_rates.setdefault(pairing.second_contender_id, []).append(
            round(FULL_WIN_RATE - pairing.win_rate, WIN_RATE_DECIMAL_PLACES)
        )
    return win_rates


def _standing_rank(standing: Standing) -> tuple[int, float]:
    average_win_rate = (
        NO_WIN_RATE_RANK if standing.average_win_rate is None else standing.average_win_rate
    )
    return (-standing.beaten, -average_win_rate)


def _standing_of(contender_id: str, number: int, win_rates: list[float]) -> Standing:
    return Standing(
        contender_id=contender_id,
        number=number,
        beaten=sum(1 for win_rate in win_rates if win_rate > EVEN_BAND.high),
        lost=sum(1 for win_rate in win_rates if win_rate < EVEN_BAND.low),
        played=len(win_rates),
        average_win_rate=sum(win_rates) / len(win_rates) if win_rates else None,
    )


def rivalries(
    contenders: Sequence[Contender],
    cases: Sequence[EvaluationCaseResult],
    *,
    tie_break: TieBreak,
    rule: ScoringRule,
) -> tuple[DuelReport, ...]:
    pairings = _all_pairings(contenders, cases, tie_break=tie_break, rule=rule)
    return tuple(pairing for pairing in pairings if pairing.shared)


def rivalry_summary(pairing: DuelReport) -> RivalrySummary:
    winners = [outcome.winner for outcome in pairing.cases]
    return RivalrySummary(
        first_contender_id=pairing.first_contender_id,
        second_contender_id=pairing.second_contender_id,
        first_wins=winners.count(CaseWinner.FIRST),
        second_wins=winners.count(CaseWinner.SECOND),
        even=winners.count(CaseWinner.EVEN),
        not_judged=winners.count(CaseWinner.NOT_JUDGED),
        shared=pairing.shared,
        win_rate=pairing.win_rate,
        decided_by_answer=sum(
            1 for outcome in pairing.cases if outcome.reason == CaseReason.ANSWER
        ),
        even_band=EVEN_BAND,
    )


def _decided(pairing: DuelReport) -> list[CaseOutcome]:
    return [
        outcome
        for outcome in pairing.cases
        if outcome.winner in (CaseWinner.FIRST, CaseWinner.SECOND)
    ]


def closest_rivalry(pairings: Sequence[DuelReport]) -> ContenderPair | None:
    if not pairings:
        return None
    closest = min(
        pairings,
        key=lambda pairing: abs((pairing.win_rate or 0.0) - EVEN_WIN_RATE),
    )
    return ContenderPair(
        first_contender_id=closest.first_contender_id,
        second_contender_id=closest.second_contender_id,
    )


def share_decided_by_answer(pairings: Sequence[DuelReport]) -> float | None:
    decided = [outcome for pairing in pairings for outcome in _decided(pairing)]
    if not decided:
        return None
    return sum(1 for outcome in decided if outcome.reason == CaseReason.ANSWER) / len(decided)


def categories_of(cases: Sequence[EvaluationCaseResult]) -> list[str]:
    return sorted({case_result.category for case_result in cases if case_result.category})


def category_win_rates(
    contenders: Sequence[Contender],
    cases: Sequence[EvaluationCaseResult],
    *,
    tie_break: TieBreak,
    rule: ScoringRule,
) -> tuple[CategoryWinRates, ...]:
    return tuple(
        CategoryWinRates(
            category=category,
            win_rates={
                standing.contender_id: standing.average_win_rate
                for standing in standings(
                    contenders,
                    [case_result for case_result in cases if case_result.category == category],
                    tie_break=tie_break,
                    rule=rule,
                )
            },
        )
        for category in categories_of(cases)
    )
