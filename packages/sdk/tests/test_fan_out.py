import threading
import time

import pytest

from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_WORKERS, fan_out
from ragson_sdk.core.latency import record_latency, recording_latency


def slow_call(label: str, seconds: float) -> str:
    time.sleep(seconds)
    record_latency("query_embedding", seconds * 1000)
    return label


def test_branches_run_at_the_same_time_and_keep_their_order():
    started = time.perf_counter()

    labels = fan_out([lambda label=label: slow_call(label, 0.1) for label in ("a", "b", "c")])

    assert labels == ["a", "b", "c"]
    assert time.perf_counter() - started < 0.25


def test_the_parent_keeps_the_slowest_branch_per_stage():
    with recording_latency() as recorder:
        fan_out([lambda: slow_call("fast", 0.02), lambda: slow_call("slow", 0.06)])

    assert recorder.breakdown() == {"query_embedding": 60.0}


def test_the_first_branch_error_propagates():
    def failing_call() -> str:
        raise ValueError("branch failed")

    with pytest.raises(ValueError, match="branch failed"):
        fan_out([lambda: slow_call("ok", 0.01), failing_call])


def test_many_branches_share_a_bounded_pool_and_keep_their_order():
    branch_count = MAXIMUM_FAN_OUT_WORKERS * 3
    thread_names: set[str] = set()

    def record_thread(position: int) -> int:
        thread_names.add(threading.current_thread().name)
        time.sleep(0.01)
        return position

    positions = fan_out(
        [lambda position=position: record_thread(position) for position in range(branch_count)]
    )

    assert positions == list(range(branch_count))
    assert len(thread_names) <= MAXIMUM_FAN_OUT_WORKERS
