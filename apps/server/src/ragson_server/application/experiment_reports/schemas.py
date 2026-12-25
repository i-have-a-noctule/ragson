from datetime import datetime
from enum import StrEnum

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.application.jobs.schemas import JobStatus


class TieBreak(StrEnum):
    LATENCY = "latency"
    COST = "cost"


class ScoringRule(StrEnum):
    JUDGE = "judge"
    GATES = "gates"


class PriceAxis(StrEnum):
    COST = "cost"
    LATENCY = "latency"


class CaseWinner(StrEnum):
    FIRST = "first"
    SECOND = "second"
    EVEN = "even"
    NOT_JUDGED = "not_judged"


class CaseReason(StrEnum):
    ANSWER = "answer"
    LATENCY = "latency"
    COST = "cost"
    EVEN = "even"
    NOT_JUDGED = "not_judged"


class RunProgress(FrozenModel):
    total_runs: int
    finished_runs: int
    failed_runs: int


class ContenderOutcome(FrozenModel):
    contender_id: str
    number: int
    quality: float | None
    quality_confidence_low: float | None
    quality_confidence_high: float | None
    right_answers: int
    wrong_answers: int
    question_count: int
    failed_runs: int
    unscored: int
    fallback_runs: int
    latency_ms: float | None
    cost_usd: float | None


class BalanceWeights(FrozenModel):
    quality: float
    speed: float
    cost: float


class ContenderPair(FrozenModel):
    first_contender_id: str
    second_contender_id: str


class Verdict(FrozenModel):
    balance_weights: BalanceWeights
    rows: tuple[ContenderOutcome, ...]
    best_contender_id: str | None
    too_close_to_call: ContenderPair | None
    baseline_contender_id: str | None
    fastest_contender_id: str | None
    cheapest_contender_id: str | None
    balanced_contender_id: str | None


class CaseDecision(FrozenModel):
    first_quality: float | None
    second_quality: float | None
    winner: CaseWinner
    reason: CaseReason


class CaseOutcome(FrozenModel):
    case_id: str
    question: str
    first_quality: float | None
    second_quality: float | None
    winner: CaseWinner
    reason: CaseReason


class DuelReport(FrozenModel):
    first_contender_id: str
    second_contender_id: str
    tie_break: TieBreak
    shared: int
    win_rate: float | None
    cases: tuple[CaseOutcome, ...]


class Standing(FrozenModel):
    contender_id: str
    number: int
    beaten: int
    lost: int
    played: int
    average_win_rate: float | None


class EvenBand(FrozenModel):
    """The win rates of a pairing that neither side won."""

    low: float
    high: float


class RivalrySummary(FrozenModel):
    first_contender_id: str
    second_contender_id: str
    first_wins: int
    second_wins: int
    even: int
    not_judged: int
    shared: int
    win_rate: float | None
    decided_by_answer: int
    even_band: EvenBand


class CategoryWinRates(FrozenModel):
    category: str
    win_rates: dict[str, float | None]


class FrontierPoint(FrozenModel):
    contender_id: str
    price: float
    quality: float


class DominatedPoint(FrozenModel):
    contender_id: str
    by_contender_id: str


class FrontierStep(FrozenModel):
    from_contender_id: str
    to_contender_id: str
    quality_gain_points: float
    extra_price: float
    price_per_point: float


class QualityFrontier(FrozenModel):
    points: tuple[FrontierPoint, ...]
    frontier_contender_ids: tuple[str, ...]
    dominated: tuple[DominatedPoint, ...]
    steps: tuple[FrontierStep, ...]
    missing_contender_ids: tuple[str, ...]


class PriceFrontiers(FrozenModel):
    cost: QualityFrontier
    latency: QualityFrontier


class ExperimentReport(FrozenModel):
    experiment_id: str
    status: JobStatus
    started_at: datetime | None
    scoring_rule: ScoringRule
    tie_break: TieBreak
    progress: RunProgress
    verdict: Verdict
    standings: tuple[Standing, ...]
    rivalries: tuple[RivalrySummary, ...]
    closest_rivalry: ContenderPair | None
    share_decided_by_answer: float | None
    category_win_rates: tuple[CategoryWinRates, ...]
    frontiers: PriceFrontiers
    default_price_axis: PriceAxis
