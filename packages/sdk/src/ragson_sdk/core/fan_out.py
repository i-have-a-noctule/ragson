from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context

from ragson_sdk.core.latency import LatencyRecorder, active_recorder, recording_latency

FAN_OUT_THREAD_NAME_PREFIX = "fan-out"
MAXIMUM_FAN_OUT_WORKERS = 8


def _run_branch[ResultT](call: Callable[[], ResultT]) -> tuple[ResultT, LatencyRecorder]:
    with recording_latency() as branch_recorder:
        return call(), branch_recorder


def fan_out[ResultT](calls: Sequence[Callable[[], ResultT]]) -> list[ResultT]:
    """Runs independent calls at the same time and records the slowest branch per stage."""
    if len(calls) <= 1:
        return [call() for call in calls]
    parent_recorder = active_recorder()
    # A pool per call: a shared pool deadlocks when every worker waits on its own branches.
    with ThreadPoolExecutor(
        max_workers=min(len(calls), MAXIMUM_FAN_OUT_WORKERS),
        thread_name_prefix=FAN_OUT_THREAD_NAME_PREFIX,
    ) as pool:
        futures = [pool.submit(copy_context().run, _run_branch, call) for call in calls]
        branches = [future.result() for future in futures]
    if parent_recorder is not None:
        parent_recorder.keep_longest([branch_recorder for _, branch_recorder in branches])
    return [branch_result for branch_result, _ in branches]
