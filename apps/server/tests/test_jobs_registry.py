import asyncio
import threading
import time
from collections.abc import Awaitable, Callable
from dataclasses import replace
from datetime import UTC, datetime
from typing import override
from uuid import uuid4

import pytest

from ragson_sdk.answering.approaches import DIRECT_APPROACH
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.evaluation.schemas import ScoringSwitches
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.testing.tracing import RecordingTracingRuntime
from ragson_server.application.jobs import service as jobs_service
from ragson_server.application.jobs.contenders import plan_experiment_execution
from ragson_server.application.jobs.errors import ExperimentNotRescorableError, UnknownJobError
from ragson_server.application.jobs.registry import MAX_COMPLETED_JOBS, JobRegistry
from ragson_server.application.jobs.runtime import ExperimentRuntime
from ragson_server.application.jobs.schemas import (
    BatchExecution,
    Experiment,
    ExperimentExecution,
    ExperimentRequest,
    JobStatus,
    JudgeProvenance,
    RunStatus,
)
from ragson_server.application.jobs.service import (
    build_experiment_comparison,
    list_experiment_summaries,
    load_experiment,
    stored_experiment,
    submit_experiment_job,
    submit_rescore_job,
)
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.schemas import StoredExperiment, Testset, TestsetCase
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness

APP_DEFAULT_ATTEMPTS = 3

TESTSET = Testset(
    testset_id="demo",
    name="Demo questions",
    source="user",
    knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
    cases=(
        TestsetCase(case_id="first", question="q", expected_answer="a"),
        TestsetCase(case_id="second", question="another q", expected_answer="b"),
    ),
    created_at=datetime.now(UTC),
    updated_at=datetime.now(UTC),
)


class ExplodingLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelRequestError("llm down")


class CrashingLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise KeyError("missing field")


class ConcurrencyCountingLanguageModel(FakeLanguageModel):
    def __init__(self, *, call_seconds: float) -> None:
        super().__init__()
        self._call_seconds = call_seconds
        self._lock = threading.Lock()
        self._in_flight = 0
        self.peak_in_flight = 0

    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        with self._lock:
            self._in_flight += 1
            self.peak_in_flight = max(self.peak_in_flight, self._in_flight)
        time.sleep(self._call_seconds)
        with self._lock:
            self._in_flight -= 1
        return super()._complete(request)


def experiment_request(*contender_ids: str, **fields: object) -> ExperimentRequest:
    return ExperimentRequest.model_validate(
        {
            **fields,
            "name": "Registry",
            "testset_id": TESTSET.testset_id,
            "knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID,
            "contenders": [
                {"contender_id": contender_id, "strategy": "simple"}
                for contender_id in contender_ids
            ],
        }
    )


def experiment_execution(
    request: ExperimentRequest, execution: BatchExecution
) -> ExperimentExecution:
    runtime = ExperimentRuntime.build(worker_threads=8, runs_per_connection=8)
    return plan_experiment_execution(
        request,
        lambda _selections, _vector_store_connection_id: execution,
        runtime,
        resolve_approach=lambda _choice: DIRECT_APPROACH,
        resolve_evaluators=lambda _choices: (),
    )


def submit(
    harness: TestHarness, request: ExperimentRequest, execution: ExperimentExecution
) -> Experiment:
    return submit_experiment_job(
        JobRegistry(),
        request,
        testset=TESTSET,
        knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        execution=execution,
        store=harness.app_database.experiments,
    )


async def wait_for_experiment(experiment: Experiment, timeout_seconds: float = 5.0) -> Experiment:
    deadline = asyncio.get_running_loop().time() + timeout_seconds
    while experiment.finished_at is None:
        assert asyncio.get_running_loop().time() < deadline, "experiment did not finish"
        await asyncio.sleep(0.01)
    return experiment


def finished_experiment(status: JobStatus) -> Experiment:
    return Experiment.model_validate(
        {
            "experiment_id": uuid4().hex,
            "name": "Tracked",
            "testset_id": TESTSET.testset_id,
            "testset_name": TESTSET.name,
            "knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID,
            "contenders": [],
            "provider_selections": {},
            "execution_tuning": {
                "request_timeout_seconds": 1.0,
                "provider_max_attempts": 1,
                "random_seed": 1,
            },
            "baseline_contender_id": "simple",
            "correctness_judge_configured": False,
            "cases": [],
            "status": status,
        }
    )


def test_get_unknown_job_raises():
    registry = JobRegistry()

    with pytest.raises(UnknownJobError, match="job not found"):
        registry.get("missing")


async def test_a_failing_contender_fails_its_runs_and_the_others_complete(tmp_path):
    harness = build_harness(tmp_path)
    working_execution = harness.batch_execution
    broken_execution = replace(
        working_execution,
        components=replace(working_execution.components, language_model=ExplodingLanguageModel()),
    )
    request = experiment_request("working", "broken")
    execution = experiment_execution(request, working_execution)
    working_contender, broken_contender = execution.contenders
    execution = replace(
        execution,
        contenders=(
            working_contender,
            replace(broken_contender, components=broken_execution.components),
        ),
    )

    experiment = await wait_for_experiment(submit(harness, request, execution))

    assert experiment.status is JobStatus.COMPLETED
    assert experiment.started_at is not None
    for case_result in experiment.cases:
        working_run, broken_run = case_result.runs
        assert (working_run.contender_id, working_run.status) == ("working", RunStatus.DONE)
        assert working_run.result is not None
        assert (broken_run.contender_id, broken_run.status) == ("broken", RunStatus.FAILED)
        assert broken_run.result is None
        assert "llm down" in broken_run.error
    assert [scorecard.contender_id for scorecard in experiment.scorecards] == ["working"]
    saved = harness.app_database.experiments.get(experiment.experiment_id)
    assert saved.summary.status == "completed"


def test_eviction_keeps_in_flight_jobs():
    registry = JobRegistry()
    for _ in range(MAX_COMPLETED_JOBS):
        finished = finished_experiment(JobStatus.COMPLETED)
        registry._jobs[finished.experiment_id] = finished
    running = finished_experiment(JobStatus.RUNNING)
    registry._jobs[running.experiment_id] = running

    registry._evict_oldest_finished_jobs()

    assert running.experiment_id in registry._jobs
    assert len(registry._jobs) == MAX_COMPLETED_JOBS
    assert registry._jobs[next(iter(registry._jobs))].status is not JobStatus.RUNNING


async def test_embeddings_warm_up_once_per_model_before_the_first_case(tmp_path):
    runtime = RecordingTracingRuntime()
    harness = build_harness(tmp_path, tracing=runtime)
    request = experiment_request("first-contender", "second-contender")

    experiment = await wait_for_experiment(
        submit(harness, request, experiment_execution(request, harness.batch_execution))
    )

    roots = [observation for observation in runtime.observations if observation.kind == "root"]
    (warm_up,) = [root for root in roots if root.name == "embedding.warm_up"]
    assert roots[0] is warm_up
    assert warm_up.input == "q"
    assert warm_up.session_id == experiment.experiment_id
    assert warm_up.tags == ("batch", "warm_up")


async def test_cases_run_in_parallel_up_to_the_run_slots(tmp_path):
    harness = build_harness(tmp_path)
    counting_model = ConcurrencyCountingLanguageModel(call_seconds=0.1)
    counting_execution = replace(
        harness.batch_execution,
        components=replace(harness.batch_execution.components, language_model=counting_model),
    )
    request = experiment_request("first", "second", max_concurrent_runs=3)

    experiment = await wait_for_experiment(
        submit(harness, request, experiment_execution(request, counting_execution))
    )

    assert experiment.status is JobStatus.COMPLETED
    assert counting_model.peak_in_flight == 3
    assert [case_result.case.case_id for case_result in experiment.cases] == ["first", "second"]


async def test_an_unexpected_error_fails_only_its_run(tmp_path):
    harness = build_harness(tmp_path)
    request = experiment_request("working", "crashing")
    execution = experiment_execution(request, harness.batch_execution)
    working_contender, crashing_contender = execution.contenders
    crashing_components = replace(
        crashing_contender.components, language_model=CrashingLanguageModel()
    )
    execution = replace(
        execution,
        contenders=(working_contender, replace(crashing_contender, components=crashing_components)),
    )

    experiment = await wait_for_experiment(submit(harness, request, execution))

    assert experiment.status is JobStatus.COMPLETED
    for case_result in experiment.cases:
        working_run, crashing_run = case_result.runs
        assert working_run.status is RunStatus.DONE
        assert working_run.evaluation is not None
        assert crashing_run.status is RunStatus.FAILED
        assert crashing_run.error == "unexpected error: KeyError"


class CountingExperimentStore:
    def __init__(self, store: ExperimentStore) -> None:
        self._store = store
        self.saved_statuses: list[str] = []

    def save(self, experiment: StoredExperiment) -> None:
        self.saved_statuses.append(experiment.summary.status)
        self._store.save(experiment)


async def test_the_experiment_is_saved_after_each_finished_case(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_service, "CHECKPOINT_INTERVAL_SECONDS", 0.0)
    harness = build_harness(tmp_path)
    counting_store = CountingExperimentStore(harness.app_database.experiments)
    request = experiment_request("only", max_concurrent_runs=1)

    experiment = submit_experiment_job(
        JobRegistry(),
        request,
        testset=TESTSET,
        knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        execution=experiment_execution(request, harness.batch_execution),
        store=counting_store,
    )
    await wait_for_experiment(experiment)

    assert counting_store.saved_statuses == ["running", "running", "completed"]


class ShownStatusStore:
    """Records the status that clients see while each save runs."""

    def __init__(self, store: ExperimentStore, registry: JobRegistry[Experiment]) -> None:
        self._store = store
        self._registry = registry
        self.saves: list[tuple[str, JobStatus]] = []

    def save(self, experiment: StoredExperiment) -> None:
        shown = self._registry.get(experiment.summary.experiment_id)
        self.saves.append((experiment.summary.status, shown.status))
        self._store.save(experiment)


async def test_an_experiment_shows_as_finished_only_after_its_save(tmp_path):
    harness = build_harness(tmp_path)
    registry: JobRegistry[Experiment] = JobRegistry()
    store = ShownStatusStore(harness.app_database.experiments, registry)
    request = experiment_request("only")
    experiment = submit_experiment_job(
        registry,
        request,
        testset=TESTSET,
        knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        execution=experiment_execution(request, harness.batch_execution),
        store=store,
    )
    await wait_for_experiment(experiment)

    rescoring = submit_rescore_job(
        experiment,
        evaluators=None,
        scoring=None,
        judge_prompts=(),
        execution_for=harness.execution_for_selections,
        runtime=ExperimentRuntime.build(worker_threads=1, runs_per_connection=1),
        experiments_registry=registry,
        store=store,
    )
    async with asyncio.timeout(5):
        while rescoring.status is JobStatus.RUNNING:
            await asyncio.sleep(0.01)

    assert rescoring.status is JobStatus.COMPLETED
    assert store.saves == [("completed", JobStatus.RUNNING)] * 2


def test_a_stored_unfinished_experiment_with_no_live_job_reads_as_failed(tmp_path):
    harness = build_harness(tmp_path)
    store = harness.app_database.experiments
    interrupted = finished_experiment(JobStatus.RUNNING)
    store.save(stored_experiment(interrupted))

    loaded = load_experiment(JobRegistry(), store, interrupted.experiment_id)
    (summary,) = list_experiment_summaries(JobRegistry(), store, limit=10)

    assert loaded.status is JobStatus.FAILED
    assert summary.status == "failed"


async def test_a_finished_job_stays_tracked_until_its_task_ends():
    registry: JobRegistry[Experiment] = JobRegistry()
    task_may_end = asyncio.Event()
    saving = finished_experiment(JobStatus.COMPLETED)
    registry.track(saving, task_may_end.wait())
    for _ in range(MAX_COMPLETED_JOBS):
        registry.track(finished_experiment(JobStatus.COMPLETED), asyncio.sleep(0))

    is_kept_while_saving = saving.experiment_id in registry._jobs
    task_may_end.set()
    await asyncio.sleep(0.01)
    registry.track(finished_experiment(JobStatus.COMPLETED), asyncio.sleep(0))

    assert is_kept_while_saving
    assert saving.experiment_id not in registry._jobs


async def test_cancel_running_stops_every_tracked_task():
    registry: JobRegistry[Experiment] = JobRegistry()
    never_set = asyncio.Event()
    registry.track(finished_experiment(JobStatus.RUNNING), never_set.wait())

    await asyncio.wait_for(registry.cancel_running(), timeout=1)

    assert not registry._running_tasks


def judged_experiment(prompt_version: str) -> Experiment:
    return finished_experiment(JobStatus.COMPLETED).model_copy(
        update={
            "judge": JudgeProvenance(
                model="jev", prompt_version=prompt_version, judged_answer_count=0, cost_usd=None
            )
        }
    )


def test_a_comparison_flags_a_change_of_judge_prompt():
    same = build_experiment_comparison(judged_experiment("a1"), judged_experiment("a1"))
    changed = build_experiment_comparison(judged_experiment("a1"), judged_experiment("b2"))

    assert same.judge_changed is False
    assert changed.judge_changed is True


def test_a_comparison_flags_a_change_of_the_scoring_switches():
    baseline = finished_experiment(JobStatus.COMPLETED)
    fewer_checks = baseline.model_copy(
        update={"scoring": ScoringSwitches(hallucination_check=False)}
    )

    assert build_experiment_comparison(baseline, fewer_checks).judge_changed is True


def test_a_running_or_unanswered_experiment_cannot_be_rescored(tmp_path):
    harness = build_harness(tmp_path)

    for experiment, reason in (
        (finished_experiment(JobStatus.RUNNING), "still running"),
        (finished_experiment(JobStatus.COMPLETED), "no stored answers"),
    ):
        with pytest.raises(ExperimentNotRescorableError, match=reason):
            submit_rescore_job(
                experiment,
                evaluators=None,
                scoring=None,
                judge_prompts=(),
                execution_for=harness.execution_for_selections,
                runtime=ExperimentRuntime.build(worker_threads=1, runs_per_connection=1),
                experiments_registry=JobRegistry(),
                store=harness.app_database.experiments,
            )


async def test_a_second_rescore_of_the_same_experiment_is_refused(tmp_path):
    harness = build_harness(tmp_path)
    registry: JobRegistry[Experiment] = JobRegistry()
    experiment = finished_experiment(JobStatus.COMPLETED)
    release = asyncio.Event()
    registry.track(experiment, release.wait())

    with pytest.raises(ExperimentNotRescorableError, match="still running"):
        submit_rescore_job(
            experiment,
            evaluators=None,
            scoring=None,
            judge_prompts=(),
            execution_for=harness.execution_for_selections,
            runtime=ExperimentRuntime.build(worker_threads=1, runs_per_connection=1),
            experiments_registry=registry,
            store=harness.app_database.experiments,
        )
    release.set()


class AttemptsRecordingRun:
    def __init__(self, execute_run: Callable[..., Awaitable[None]]) -> None:
        self._execute_run = execute_run
        self.attempts_seen: list[int] = []

    async def __call__(self, *arguments: object, **keyword_arguments: object) -> None:
        self.attempts_seen.append(CallAttempts.fixed(APP_DEFAULT_ATTEMPTS).current())
        await self._execute_run(*arguments, **keyword_arguments)


async def test_every_run_of_an_experiment_uses_its_attempts_per_model_call(tmp_path, monkeypatch):
    recording_run = AttemptsRecordingRun(jobs_service._execute_run)  # pyright: ignore[reportPrivateUsage]
    monkeypatch.setattr(jobs_service, "_execute_run", recording_run)
    harness = build_harness(tmp_path)
    request = experiment_request("only", provider_max_attempts=1)

    experiment = await wait_for_experiment(
        submit(harness, request, experiment_execution(request, harness.batch_execution))
    )

    assert experiment.execution_tuning.provider_max_attempts == 1
    assert recording_run.attempts_seen == [1] * len(TESTSET.cases)
    assert CallAttempts.fixed(APP_DEFAULT_ATTEMPTS).current() == APP_DEFAULT_ATTEMPTS
