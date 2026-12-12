from collections.abc import Sequence
from itertools import pairwise

from ragson_server.application.experiment_reports.schemas import (
    ContenderOutcome,
    DominatedPoint,
    FrontierPoint,
    FrontierStep,
    PriceAxis,
    QualityFrontier,
    Verdict,
)

POINTS_PER_UNIT = 100.0


def price_of(outcome: ContenderOutcome, axis: PriceAxis) -> float | None:
    return outcome.cost_usd if axis == PriceAxis.COST else outcome.latency_ms


def default_price_axis_of(verdict: Verdict) -> PriceAxis:
    has_reported_cost = any(outcome.cost_usd is not None for outcome in verdict.rows)
    return PriceAxis.COST if has_reported_cost else PriceAxis.LATENCY


def frontier_of(verdict: Verdict, axis: PriceAxis) -> QualityFrontier:
    points = [
        FrontierPoint(contender_id=outcome.contender_id, price=price, quality=outcome.quality)
        for outcome in verdict.rows
        if outcome.quality is not None and (price := price_of(outcome, axis)) is not None
    ]
    placed_ids = {point.contender_id for point in points}
    frontier = quality_frontier(points)
    return QualityFrontier(
        points=tuple(points),
        frontier_contender_ids=tuple(point.contender_id for point in frontier),
        dominated=dominated_points(points, frontier),
        steps=frontier_steps(frontier),
        missing_contender_ids=tuple(
            outcome.contender_id
            for outcome in verdict.rows
            if outcome.contender_id not in placed_ids
        ),
    )


def _cheapest_first(points: Sequence[FrontierPoint]) -> list[FrontierPoint]:
    return sorted(points, key=lambda point: (point.price, -point.quality))


def quality_frontier(points: Sequence[FrontierPoint]) -> list[FrontierPoint]:
    frontier: list[FrontierPoint] = []
    for point in _cheapest_first(points):
        if not frontier or point.quality > frontier[-1].quality:
            frontier.append(point)
    return frontier


def dominated_points(
    points: Sequence[FrontierPoint], frontier: Sequence[FrontierPoint]
) -> tuple[DominatedPoint, ...]:
    ordered = _cheapest_first(points)
    frontier_ids = {point.contender_id for point in frontier}
    dominated: list[DominatedPoint] = []
    for point in ordered:
        if point.contender_id in frontier_ids:
            continue
        dominating = next(
            (
                other
                for other in ordered
                if other.contender_id != point.contender_id
                and other.price <= point.price
                and other.quality >= point.quality
            ),
            None,
        )
        if dominating is not None:
            dominated.append(
                DominatedPoint(
                    contender_id=point.contender_id, by_contender_id=dominating.contender_id
                )
            )
    return tuple(dominated)


def frontier_steps(frontier: Sequence[FrontierPoint]) -> tuple[FrontierStep, ...]:
    return tuple(_step(cheaper, dearer) for cheaper, dearer in pairwise(frontier))


def _step(cheaper: FrontierPoint, dearer: FrontierPoint) -> FrontierStep:
    quality_gain_points = (dearer.quality - cheaper.quality) * POINTS_PER_UNIT
    extra_price = dearer.price - cheaper.price
    return FrontierStep(
        from_contender_id=cheaper.contender_id,
        to_contender_id=dearer.contender_id,
        quality_gain_points=quality_gain_points,
        extra_price=extra_price,
        price_per_point=extra_price / quality_gain_points,
    )
