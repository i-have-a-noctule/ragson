import time

import pytest

from rag_sdk.core.fan_out import fan_out
from rag_sdk.core.latency import record_latency, recording_latency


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
