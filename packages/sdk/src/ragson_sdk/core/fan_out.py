import asyncio
from collections.abc import Awaitable, Callable, Sequence
from time import perf_counter

from ragson_sdk.core.latency import (
    LatencyRecorder,
    active_recorder,
    elapsed_milliseconds_since,
    recording_latency,
)

MAXIMUM_FAN_OUT_CALLS = 8


async def _run_branch[ResultT](
    call: Callable[[], Awaitable[ResultT]], slots: asyncio.Semaphore
) -> tuple[ResultT, LatencyRecorder]:
    async with slots:
        with recording_latency() as branch_recorder:
            return await call(), branch_recorder


async def fan_out[ResultT](calls: Sequence[Callable[[], Awaitable[ResultT]]]) -> list[ResultT]:
    """Runs independent calls at the same time and records the slowest branch per stage.

    The recorded stages of the group add up to no more than the time the group took.
    """
    if len(calls) <= 1:
        return [await call() for call in calls]
    parent_recorder = active_recorder()
    slots = asyncio.Semaphore(MAXIMUM_FAN_OUT_CALLS)
    started = perf_counter()
    # Every branch finishes before the first error rises: a paid call must reach its cache.
    outcomes = await asyncio.gather(
        *(_run_branch(call, slots) for call in calls), return_exceptions=True
    )
    wall_milliseconds = elapsed_milliseconds_since(started)
    branches: list[tuple[ResultT, LatencyRecorder]] = []
    for outcome in outcomes:
        if isinstance(outcome, BaseException):
            raise outcome
        branches.append(outcome)
    if parent_recorder is not None:
        parent_recorder.keep_longest(
            [branch_recorder for _, branch_recorder in branches],
            wall_milliseconds=wall_milliseconds,
        )
    return [branch_result for branch_result, _ in branches]
