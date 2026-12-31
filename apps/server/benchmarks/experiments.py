"""Offline benchmark of experiment execution, on the real server and the real stores.

Starts a private server on the test containers, with a WireMock lane as its provider. The lane
answers with the latency of a real provider, so a run costs nothing and repeats. Prints one JSON
line. Read a number only against another run on the same machine.
"""

import argparse
import json
import resource
import statistics
import sys
import time
from collections import defaultdict
from collections.abc import Iterable, Sequence
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from ragson_testkit.server import OPEN_EXPERIMENT_STATES, RunningServer, server_environment
from ragson_testkit.stack import TestStack
from ragson_testkit.wiremock import Lane

CHAT_MEDIAN_MS = 400.0
CHAT_SIGMA = 0.5
EMBEDDING_MEDIAN_MS = 60.0
EMBEDDING_SIGMA = 0.3
POLL_SECONDS = 0.1
DEADLINE_SECONDS = 600.0
MILLISECONDS = 1000
# macOS reports the peak memory of a process in bytes, and Linux in kilobytes.
PEAK_MEMORY_UNITS_PER_MB = 1024 * 1024 if sys.platform == "darwin" else 1024

FILES = {
    "refunds.md": "# Refunds\n\nA refund takes five days.",
    "shipping.md": "# Shipping\n\nThe shipping cost is flat.",
}


def percentile(values: Sequence[float], fraction: float) -> float:
    ordered = sorted(values)
    return ordered[round(fraction * (len(ordered) - 1))]


def distribution(values: Sequence[float]) -> dict[str, float]:
    if not values:
        return {"n": 0}
    return {
        "p50": round(percentile(values, 0.50), 1),
        "p90": round(percentile(values, 0.90), 1),
        "p95": round(percentile(values, 0.95), 1),
        "p99": round(percentile(values, 0.99), 1),
        "mean": round(statistics.fmean(values), 1),
        "n": len(values),
    }


def peak_in_flight(call_times: Iterable[tuple[float, float]]) -> int:
    # At the same moment an end sorts before a start, so two calls in a row never count as two.
    changes = sorted(change for start, end in call_times for change in ((start, 1), (end, -1)))
    peak = in_flight = 0
    for _, change in changes:
        in_flight += change
        peak = max(peak, in_flight)
    return peak


def prepared_testset(server: RunningServer, knowledge_base_id: str, case_count: int) -> str:
    server.publish_documents(knowledge_base_id, FILES)
    server.build_index(knowledge_base_id)
    return server.create_testset(
        knowledge_base_id,
        [
            {
                "question": f"How long does refund {number} take?",
                "expected_answer": "A refund takes five days.",
            }
            for number in range(case_count)
        ],
    )


def finished_experiments(
    server: RunningServer, experiment_ids: Sequence[str]
) -> tuple[list[dict[str, Any]], list[float]]:
    """The experiments once all of them end, and the time of each status request in ms."""
    poll_ms: list[float] = []
    deadline = time.monotonic() + DEADLINE_SECONDS
    while time.monotonic() < deadline:
        experiments: list[dict[str, Any]] = []
        for experiment_id in experiment_ids:
            started = time.perf_counter()
            response = server.client.get(f"/experiments/{experiment_id}").raise_for_status()
            poll_ms.append((time.perf_counter() - started) * MILLISECONDS)
            experiments.append(response.json())
        if not any(experiment["status"] in OPEN_EXPERIMENT_STATES for experiment in experiments):
            return experiments, poll_ms
        time.sleep(POLL_SECONDS)
    raise TimeoutError(f"the experiments did not end in {DEADLINE_SECONDS} s")


def measured_experiments(
    server: RunningServer, lane: Lane, arguments: argparse.Namespace
) -> dict[str, Any]:
    knowledge_base_id = f"benchmark_{uuid4().hex[:8]}"
    testset_id = prepared_testset(server, knowledge_base_id, arguments.cases)
    # Only now, so the index build is fast and stays out of the numbers.
    lane.pace("chat/completions", median_milliseconds=CHAT_MEDIAN_MS, sigma=CHAT_SIGMA)
    lane.pace("embeddings", median_milliseconds=EMBEDDING_MEDIAN_MS, sigma=EMBEDDING_SIGMA)
    calls_before = len(lane.call_times())

    started = time.perf_counter()
    experiment_ids = [
        server.start_experiment(
            knowledge_base=knowledge_base_id,
            testset=testset_id,
            contenders=dict.fromkeys(arguments.contenders, "careful"),
            contender_options={name: {"strategy": name} for name in arguments.contenders},
            max_concurrent_runs=arguments.max_concurrent_runs,
        )
        for _ in range(arguments.parallel_experiments)
    ]
    experiments, poll_ms = finished_experiments(server, experiment_ids)
    wall_seconds = time.perf_counter() - started

    runs = [
        run for experiment in experiments for case in experiment["cases"] for run in case["runs"]
    ]
    latency_ms: defaultdict[str, list[float]] = defaultdict(list)
    for run in runs:
        if run["result"] is not None:
            latency_ms[run["strategy"]].append(run["result"]["latency_ms"])
    call_times = lane.call_times()
    return {
        "cases": arguments.cases,
        "contenders": arguments.contenders,
        "parallel_experiments": arguments.parallel_experiments,
        "max_concurrent_runs": arguments.max_concurrent_runs,
        "connection_limit": arguments.connection_limit,
        "statuses": [experiment["status"] for experiment in experiments],
        "wall_s": round(wall_seconds, 2),
        "runs": len(runs),
        "failed_or_unscored_runs": sum(run["evaluation"] is None for run in runs),
        "throughput_runs_per_s": round(len(runs) / wall_seconds, 2),
        "run_latency_ms": distribution(
            [value for values in latency_ms.values() for value in values]
        ),
        "run_latency_ms_by_strategy": {
            strategy: distribution(values) for strategy, values in latency_ms.items()
        },
        "poll_ms": distribution(poll_ms),
        "provider_calls": len(call_times) - calls_before,
        "peak_provider_in_flight": peak_in_flight(call_times),
    }


def benchmark(arguments: argparse.Namespace) -> dict[str, Any]:
    stack = TestStack()
    lane = Lane(
        server_url=f"http://{stack.address('wiremock', 8080)}",
        lane_id=f"benchmark_{uuid4().hex[:8]}",
    )
    environment = {
        **server_environment(stack=stack, lane=lane),
        "PROVIDER_MAX_CONCURRENT_RUNS_PER_CONNECTION": str(arguments.connection_limit),
    }
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    with TemporaryDirectory() as directory:
        server = RunningServer(directory=Path(directory), environment=environment)
        try:
            measures = measured_experiments(server, lane, arguments)
        finally:
            server.close()
    # The system reports these once the server has stopped, so they include its start.
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    return {
        **measures,
        "cpu_s": round(after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime, 2),
        "peak_rss_mb": round(after.ru_maxrss / PEAK_MEMORY_UNITS_PER_MB, 1),
    }


def parsed_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", type=int, default=12)
    parser.add_argument(
        "--contenders",
        type=lambda names: names.split(","),
        default=["simple", "hybrid_bm25", "hybrid_bm25_rerank", "just_grep"],
        help="architectures, separated by commas",
    )
    parser.add_argument("--parallel-experiments", type=int, default=1)
    parser.add_argument("--max-concurrent-runs", type=int, default=8)
    parser.add_argument("--connection-limit", type=int, default=8)
    return parser.parse_args()


if __name__ == "__main__":
    sys.stdout.write(json.dumps(benchmark(parsed_arguments())) + "\n")
