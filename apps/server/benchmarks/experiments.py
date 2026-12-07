"""Offline benchmark of experiment execution.

Runs whole experiments through the real FastAPI app and scheduler, with fake providers that sleep
to copy network latency, and prints one JSON line with latency percentiles and resource use.
"""

import argparse
import asyncio
import json
import math
import random
import resource
import statistics
import sys
import threading
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import override

from fastapi.testclient import TestClient
from tests.conftest import build_harness, write_demo_bundle
from tests.test_api_e2e import make_client

from rag_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from rag_sdk.evaluation.schemas import (
    CorrectnessJudgment,
    CorrectnessJudgmentRequest,
    FlaggedSpan,
    HallucinationDetectionRequest,
)
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.strategies.schemas import ProviderProvenance
from rag_sdk.testing import evaluation as fake_evaluation
from rag_sdk.testing.embeddings import FakeEmbeddingModel
from rag_sdk.testing.language_models import FakeLanguageModel
from rag_sdk.testing.vector_stores import FakeVectorStore
from rag_sdk.vector_stores.schemas import VectorMatch, VectorQueryRequest
from rag_server.api.experiments.dependencies import get_execution_for_selections
from rag_server.application.jobs import service
from rag_server.application.jobs.schemas import BatchExecution, Experiment
from rag_server.application.providers.role_schemas import ProviderSelections

LANGUAGE_MODEL_MEDIAN_MS = 400.0
LANGUAGE_MODEL_SIGMA = 0.5
EMBEDDING_MEDIAN_MS = 60.0
EMBEDDING_SIGMA = 0.3
VECTOR_QUERY_MEDIAN_MS = 15.0
VECTOR_QUERY_SIGMA = 0.3
HALLUCINATION_DETECTOR_MEDIAN_MS = 80.0
HALLUCINATION_DETECTOR_SIGMA = 0.2
RANDOM_SEED = 7
POLL_INTERVAL_SECONDS = 0.1
INGEST_TIMEOUT_SECONDS = 60.0
INGEST_POLL_INTERVAL_SECONDS = 0.05
LOOP_PROBE_INTERVAL_SECONDS = 0.02
MILLISECONDS_PER_SECOND = 1000.0
BYTES_PER_MEBIBYTE = 1024 * 1024
BENCH_CONNECTION_ID = "bench:provider"
BENCH_DATASET_ID = "bench"
DEMO_KNOWLEDGE_BASE_ID = "demo_kb"
TERMINAL_STATUSES = frozenset({"completed", "failed"})
DEFAULT_CONTENDERS = "simple,hybrid_bm25,hybrid_bm25_rerank,multi_query"
QUESTIONS = (
    "¿Qué es la búsqueda híbrida en RAG?",
    "¿Cómo funciona el reranking?",
    "¿Qué es un grafo de conocimiento?",
    "¿Cuándo usar multi query?",
    "¿Qué hace el juez de evidencia?",
    "¿Qué es BM25?",
    "¿Qué es un chunk?",
    "¿Cómo se mide la latencia?",
)


class ProviderLoad:
    """Counts the provider calls in flight; an optional cap queues calls like a rate-limited key."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cap: threading.BoundedSemaphore | None = None
        self._in_flight = 0
        self.peak_in_flight = 0

    def reset(self, *, cap: int) -> None:
        self._cap = threading.BoundedSemaphore(cap) if cap else None
        self._in_flight = 0
        self.peak_in_flight = 0

    def call(self, median_ms: float, sigma: float) -> None:
        cap = self._cap
        if cap is not None:
            cap.acquire()
        with self._lock:
            self._in_flight += 1
            self.peak_in_flight = max(self.peak_in_flight, self._in_flight)
        try:
            sleep_around(median_ms, sigma)
        finally:
            with self._lock:
                self._in_flight -= 1
            if cap is not None:
                cap.release()


PROVIDER_LOAD = ProviderLoad()
LOCAL_DEVICE_LOCK = threading.Lock()


def sleep_around(median_ms: float, sigma: float) -> None:
    time.sleep(random.lognormvariate(math.log(median_ms), sigma) / MILLISECONDS_PER_SECOND)


class SlowLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        PROVIDER_LOAD.call(LANGUAGE_MODEL_MEDIAN_MS, LANGUAGE_MODEL_SIGMA)
        return super()._complete(request)


class SlowEmbeddingModel(FakeEmbeddingModel):
    @override
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        PROVIDER_LOAD.call(EMBEDDING_MEDIAN_MS, EMBEDDING_SIGMA)
        return super()._embed_batch(texts, input_type)


class SlowVectorStore(FakeVectorStore):
    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        sleep_around(VECTOR_QUERY_MEDIAN_MS, VECTOR_QUERY_SIGMA)
        return super()._query(request)


class SlowCorrectnessJudge(fake_evaluation.FakeCorrectnessJudge):
    @override
    def _judge(self, request: CorrectnessJudgmentRequest) -> CorrectnessJudgment:
        PROVIDER_LOAD.call(LANGUAGE_MODEL_MEDIAN_MS, LANGUAGE_MODEL_SIGMA)
        return super()._judge(request)


class SlowHallucinationDetector(fake_evaluation.FakeHallucinationDetector):
    @override
    def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        with LOCAL_DEVICE_LOCK:
            sleep_around(HALLUCINATION_DETECTOR_MEDIAN_MS, HALLUCINATION_DETECTOR_SIGMA)
        return super()._detect(request)


class ExperimentProbe:
    """Times every case and samples event-loop lag and threads while an experiment runs."""

    def __init__(self) -> None:
        self.case_wall_ms: list[float] = []
        self.loop_lag_ms: list[float] = []
        self.peak_threads = threading.active_count()

    def reset(self) -> None:
        self.case_wall_ms.clear()
        self.loop_lag_ms.clear()
        self.peak_threads = threading.active_count()

    async def sample_loop(self, stop: asyncio.Event) -> None:
        while not stop.is_set():
            started = time.perf_counter()
            await asyncio.sleep(LOOP_PROBE_INTERVAL_SECONDS)
            lag_seconds = time.perf_counter() - started - LOOP_PROBE_INTERVAL_SECONDS
            self.loop_lag_ms.append(max(0.0, lag_seconds * MILLISECONDS_PER_SECOND))
            self.peak_threads = max(self.peak_threads, threading.active_count())


PROBE = ExperimentProbe()
SCHEDULED_RUN_CASE = service._run_case
SCHEDULED_RUN_EXPERIMENT = service._run_experiment


async def _timed_run_case(*arguments: object) -> None:
    started = time.perf_counter()
    await SCHEDULED_RUN_CASE(*arguments)
    PROBE.case_wall_ms.append((time.perf_counter() - started) * MILLISECONDS_PER_SECOND)


async def _sampled_run_experiment(*arguments: object) -> object:
    stop = asyncio.Event()
    sampler = asyncio.create_task(PROBE.sample_loop(stop))
    try:
        return await SCHEDULED_RUN_EXPERIMENT(*arguments)
    finally:
        stop.set()
        await sampler


def install_probe() -> None:
    # Measurement only: both wrappers call the real scheduler unchanged.
    fake_evaluation.FakeHallucinationDetector = SlowHallucinationDetector
    service._run_case = _timed_run_case
    service._run_experiment = _sampled_run_experiment


def percentile(values: Sequence[float], fraction: float) -> float:
    if not values:
        return float("nan")
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, math.ceil(fraction * len(ordered)) - 1))
    return round(ordered[index], 1)


def distribution(values: Sequence[float]) -> dict[str, float]:
    return {
        "p50": percentile(values, 0.5),
        "p90": percentile(values, 0.9),
        "p99": percentile(values, 0.99),
        "mean": round(statistics.fmean(values), 1) if values else float("nan"),
        "n": len(values),
    }


def write_dataset(datasets_directory: Path, case_count: int) -> None:
    datasets_directory.mkdir(parents=True, exist_ok=True)
    cases = [
        {
            "case_id": f"case_{index}",
            "question": f"{QUESTIONS[index % len(QUESTIONS)]} ({index})",
            "expected_answer": "concepts/hybrid.md",
            "category": "concepts",
        }
        for index in range(case_count)
    ]
    dataset = {
        "dataset_id": BENCH_DATASET_ID,
        "name": "Bench questions",
        "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
        "cases": cases,
    }
    (datasets_directory / f"{BENCH_DATASET_ID}.json").write_text(
        json.dumps(dataset), encoding="utf-8"
    )


def bench_batch_execution(batch: BatchExecution) -> BatchExecution:
    # One provider connection for every role, so the connection gate bounds the whole load.
    provenance = (
        ProviderProvenance(
            role="llm", connection_id=BENCH_CONNECTION_ID, provider_type="bench", model="chat"
        ),
    )
    return replace(
        batch,
        components=replace(batch.components, provenance=provenance),
        correctness_judge_configured=True,
    )


def execution_for_bench(batch: BatchExecution) -> Callable[[ProviderSelections], BatchExecution]:
    return lambda _selections: batch


def wait_until_ingested(client: TestClient) -> None:
    deadline = time.monotonic() + INGEST_TIMEOUT_SECONDS
    while client.get("/health").json().get("knowledge_bases") == "syncing":
        if time.monotonic() > deadline:
            raise TimeoutError("the demo knowledge base did not finish its ingest")
        time.sleep(INGEST_POLL_INTERVAL_SECONDS)


def submit_experiments(client: TestClient, arguments: argparse.Namespace) -> list[str]:
    contenders = [
        {"contender_id": strategy, "strategy": strategy} for strategy in arguments.contenders
    ]
    request: dict[str, object] = {
        "dataset_id": BENCH_DATASET_ID,
        "knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID,
        "contenders": contenders,
    }
    if arguments.max_concurrent_runs is not None:
        request["max_concurrent_runs"] = arguments.max_concurrent_runs
    experiment_ids: list[str] = []
    for index in range(arguments.parallel_experiments):
        response = client.post("/experiments", json={**request, "name": f"bench {index}"})
        if response.status_code != 202:
            raise RuntimeError(f"experiment refused: {response.status_code} {response.text}")
        experiment_ids.append(response.json()["experiment_id"])
    return experiment_ids


def poll_until_finished(
    client: TestClient, experiment_ids: Sequence[str]
) -> tuple[dict[str, dict[str, object]], list[float]]:
    poll_ms: list[float] = []
    finished: dict[str, dict[str, object]] = {}
    while len(finished) < len(experiment_ids):
        for experiment_id in experiment_ids:
            if experiment_id in finished:
                continue
            started = time.perf_counter()
            body = client.get(f"/experiments/{experiment_id}").json()
            poll_ms.append((time.perf_counter() - started) * MILLISECONDS_PER_SECOND)
            if body["status"] in TERMINAL_STATUSES:
                finished[experiment_id] = body
        time.sleep(POLL_INTERVAL_SECONDS)
    return finished, poll_ms


@dataclass(frozen=True)
class FinishedRun:
    strategy: str
    status: str
    latency_ms: float | None
    is_scored: bool


def finished_runs(experiments: Sequence[Experiment]) -> list[FinishedRun]:
    return [
        FinishedRun(
            strategy=run.strategy,
            status=run.status.value,
            latency_ms=run.result.latency_ms if run.result is not None else None,
            is_scored=run.evaluation is not None,
        )
        for experiment in experiments
        for case_result in experiment.cases
        for run in case_result.runs
    ]


def latency_by_strategy(runs: Sequence[FinishedRun]) -> dict[str, dict[str, float]]:
    strategies = dict.fromkeys(run.strategy for run in runs)
    return {
        strategy: distribution(
            [
                run.latency_ms
                for run in runs
                if run.strategy == strategy and run.latency_ms is not None
            ]
        )
        for strategy in strategies
    }


def run_scenario(arguments: argparse.Namespace) -> dict[str, object]:
    random.seed(RANDOM_SEED)
    PROVIDER_LOAD.reset(cap=arguments.provider_limit)
    PROBE.reset()
    with TemporaryDirectory() as scratch:
        scratch_path = Path(scratch)
        write_demo_bundle(scratch_path / DEMO_KNOWLEDGE_BASE_ID)
        write_dataset(scratch_path / "datasets", arguments.cases)
        harness = build_harness(
            scratch_path,
            evaluation_datasets_directory=scratch_path / "datasets",
            embedding_model=SlowEmbeddingModel(),
            vector_store=SlowVectorStore(),
            language_model=SlowLanguageModel(),
            judge_language_model=SlowLanguageModel(model_name="fake-judge"),
            experiment_worker_threads=arguments.worker_threads,
            provider_max_concurrent_runs_per_connection=arguments.connection_limit,
        )
        harness.correctness_judge = SlowCorrectnessJudge()
        client, _ = make_client(scratch_path, harness=harness)
        bench_batch = bench_batch_execution(harness.batch_execution)
        client.app.dependency_overrides[get_execution_for_selections] = lambda: execution_for_bench(
            bench_batch
        )
        with client:
            client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
            wait_until_ingested(client)
            usage_before = resource.getrusage(resource.RUSAGE_SELF)
            started = time.perf_counter()
            experiment_ids = submit_experiments(client, arguments)
            finished, poll_ms = poll_until_finished(client, experiment_ids)
            wall_seconds = time.perf_counter() - started
            usage_after = resource.getrusage(resource.RUSAGE_SELF)

    experiments = [Experiment.model_validate(body) for body in finished.values()]
    runs = finished_runs(experiments)
    run_latency_ms = [run.latency_ms for run in runs if run.latency_ms is not None]
    failed_or_unscored = sum(1 for run in runs if run.status != "done" or not run.is_scored)
    return {
        "cases": arguments.cases,
        "contenders": len(arguments.contenders),
        "parallel_experiments": arguments.parallel_experiments,
        "max_concurrent_runs": experiments[0].execution_tuning.max_concurrent_runs,
        "worker_threads": arguments.worker_threads,
        "connection_limit": arguments.connection_limit,
        "provider_limit": arguments.provider_limit,
        "statuses": sorted(experiment.status.value for experiment in experiments),
        "wall_s": round(wall_seconds, 2),
        "runs": len(runs),
        "failed_or_unscored_runs": failed_or_unscored,
        "throughput_runs_per_s": round(len(runs) / wall_seconds, 2),
        "run_latency_ms": distribution(run_latency_ms),
        "run_latency_ms_by_strategy": latency_by_strategy(runs),
        "case_wall_ms": distribution(PROBE.case_wall_ms),
        "poll_ms": distribution(poll_ms),
        "loop_lag_ms": distribution(PROBE.loop_lag_ms),
        "cpu_s": round(
            (usage_after.ru_utime - usage_before.ru_utime)
            + (usage_after.ru_stime - usage_before.ru_stime),
            2,
        ),
        # macOS reports ru_maxrss in bytes.
        "peak_rss_mb": round(usage_after.ru_maxrss / BYTES_PER_MEBIBYTE, 1),
        "peak_threads": PROBE.peak_threads,
        "peak_provider_in_flight": PROVIDER_LOAD.peak_in_flight,
    }


def parsed_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", type=int, default=12)
    parser.add_argument(
        "--contenders", default=DEFAULT_CONTENDERS, type=lambda text: text.split(",")
    )
    parser.add_argument("--parallel-experiments", type=int, default=1)
    parser.add_argument(
        "--max-concurrent-runs",
        type=int,
        default=None,
        help="Sent in the request; omit it to use the server default.",
    )
    parser.add_argument("--worker-threads", type=int, default=64)
    parser.add_argument(
        "--connection-limit",
        type=int,
        default=8,
        help="Runs in flight per provider connection, across every experiment.",
    )
    parser.add_argument(
        "--provider-limit",
        type=int,
        default=0,
        help="Calls the fake provider serves at once; 0 means no limit.",
    )
    return parser.parse_args()


def main() -> None:
    install_probe()
    sys.stdout.write(json.dumps(run_scenario(parsed_arguments())) + "\n")


if __name__ == "__main__":
    main()
