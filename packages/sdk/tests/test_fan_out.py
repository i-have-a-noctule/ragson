import asyncio
import time
from functools import partial

import pytest

from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_CALLS, fan_out
from ragson_sdk.core.latency import record_latency, recording_latency


async def slow_call(label: str, seconds: float) -> str:
    await asyncio.sleep(seconds)
    record_latency("query_embedding", seconds * 1000)
    return label


async def test_branches_run_at_the_same_time_and_keep_their_order():
    started = time.perf_counter()

    labels = await fan_out([partial(slow_call, label, 0.1) for label in ("a", "b", "c")])

    assert labels == ["a", "b", "c"]
    assert time.perf_counter() - started < 0.25


async def test_the_parent_keeps_the_slowest_branch_per_stage():
    with recording_latency() as recorder:
        await fan_out([partial(slow_call, "fast", 0.02), partial(slow_call, "slow", 0.06)])

    assert recorder.breakdown() == {"query_embedding": 60.0}


async def test_the_first_branch_error_rises_after_every_branch_ended():
    ended: list[str] = []

    async def failing_call() -> str:
        raise ValueError("branch failed")

    async def paid_call() -> str:
        await asyncio.sleep(0.02)
        ended.append("paid")
        return "paid"

    with pytest.raises(ValueError, match="branch failed"):
        await fan_out([failing_call, paid_call])
    assert ended == ["paid"]


async def test_many_branches_stay_under_the_call_limit_and_keep_their_order():
    branch_count = MAXIMUM_FAN_OUT_CALLS * 3
    open_calls = 0
    most_open_calls = 0

    async def counted_call(position: int) -> int:
        nonlocal open_calls, most_open_calls
        open_calls += 1
        most_open_calls = max(most_open_calls, open_calls)
        await asyncio.sleep(0.01)
        open_calls -= 1
        return position

    positions = await fan_out([partial(counted_call, position) for position in range(branch_count)])

    assert positions == list(range(branch_count))
    assert most_open_calls == MAXIMUM_FAN_OUT_CALLS
