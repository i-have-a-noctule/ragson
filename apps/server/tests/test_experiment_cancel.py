import asyncio
import threading
import time
from dataclasses import replace

import pytest

from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.experiment_reports.schemas import TieBreak
from ragson_server.application.experiment_reports.service import build_experiment_report
from ragson_server.application.jobs import service as jobs_service
from ragson_server.application.jobs.errors import (
    ExperimentNotRunningError,
    ExperimentStillRunningError,
)
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import Experiment, JobStatus, RunStatus
from ragson_server.application.jobs.service import (
    RESCORE_CANCELLED_REASON,
    cancel_experiment,
    delete_experiment,
    load_experiment,
    rename_experiment,
    submit_experiment_job,
    submit_rescore_job,
)
from ragson_server.infrastructure.app_database.errors import UnknownExperimentError
from tests.conftest import TestHarness, build_harness
from tests.test_api_e2e import demo_experiment_request, make_experiment_client
from tests.test_jobs_registry import (
    TESTSET,
    ConcurrencyCountingLanguageModel,
    experiment_execution,
    experiment_request,
    wait_for_experiment,
)

SLOW_CALL_SECONDS = 30.0


class ExperimentSetup:
    def __init__(self, tmp_path) -> None:
        self.harness: TestHarness = build_harness(tmp_path)
        self.store = self.harness.app_database.experiments
        self.registry: JobRegistry[Experiment] = JobRegistry()

    async def submitted(self, *, answer_seconds: float, max_concurrent_runs: int = 1) -> Experiment:
        request = experiment_request("fast", "slow", max_concurrent_runs=max_concurrent_runs)
        execution = await experiment_execution(request, await self.harness.batch_execution())
        fast, slow = execution.contenders
        slow_model = ConcurrencyCountingLanguageModel(call_seconds=answer_seconds)
        slow = replace(slow, components=replace(slow.components, language_model=slow_model))
        return submit_experiment_job(
            self.registry,
            request,
            testset=TESTSET,
            knowledge_bases_directory=self.harness.settings.knowledge_bases_directory,
            execution=replace(execution, contenders=(fast, slow)),
            store=self.store,
            leases=ClientLeases(),
        )

    async def rescored(self, experiment: Experiment, execution_for) -> Experiment:
        return await submit_rescore_job(
            experiment,
            evaluators=None,
            scoring=None,
            judge_prompts=(),
            execution_for=execution_for,
            connection_gates=ConnectionGates(runs_per_connection=1),
            experiments_registry=self.registry,
            store=self.store,
            leases=ClientLeases(),
        )


async def wait_for_a_finished_answer(experiment: Experiment) -> None:
    async with asyncio.timeout(5):
        while experiment.cases[0].runs[0].evaluation is None:
            await asyncio.sleep(0.01)


async def test_a_cancel_stops_the_open_calls_and_keeps_the_finished_answers(tmp_path):
    setup = ExperimentSetup(tmp_path)
    experiment = await setup.submitted(answer_seconds=SLOW_CALL_SECONDS)
    await wait_for_a_finished_answer(experiment)
    started = time.perf_counter()

    cancelled = await cancel_experiment(setup.registry, setup.store, experiment.experiment_id)

    assert time.perf_counter() - started < 1
    assert cancelled.status is JobStatus.CANCELLED
    stored = await load_experiment(JobRegistry(), setup.store, experiment.experiment_id)
    assert stored.status is JobStatus.CANCELLED
    assert stored.finished_at is not None
    assert [[run.status for run in case_result.runs] for case_result in stored.cases] == [
        [RunStatus.DONE, RunStatus.CANCELLED],
        [RunStatus.CANCELLED, RunStatus.CANCELLED],
    ]
    assert stored.cases[0].runs[0].evaluation is not None
    assert stored.scorecards == []


async def test_a_server_stop_still_fails_the_experiment(tmp_path):
    setup = ExperimentSetup(tmp_path)
    experiment = await setup.submitted(answer_seconds=SLOW_CALL_SECONDS)
    await wait_for_a_finished_answer(experiment)

    await setup.registry.cancel_running()

    assert experiment.status is JobStatus.FAILED


async def test_a_cancelled_experiment_can_be_rescored(tmp_path):
    setup = ExperimentSetup(tmp_path)
    experiment = await setup.submitted(answer_seconds=SLOW_CALL_SECONDS)
    await wait_for_a_finished_answer(experiment)
    await cancel_experiment(setup.registry, setup.store, experiment.experiment_id)

    rescoring = await setup.rescored(experiment, setup.harness.execution_for_selections)
    async with asyncio.timeout(5):
        while setup.registry.is_running(experiment.experiment_id):
            await asyncio.sleep(0.01)

    assert rescoring.rescore_error is None
    assert rescoring.status is JobStatus.CANCELLED
    assert [scorecard.contender_id for scorecard in rescoring.scorecards] == ["fast"]


async def test_a_cancelled_rescore_keeps_the_status_and_the_scores(tmp_path, monkeypatch):
    setup = ExperimentSetup(tmp_path)
    finished = await wait_for_experiment(await setup.submitted(answer_seconds=0))
    scorecards = finished.scorecards
    batch = await setup.harness.batch_execution()

    async def never_ends(_request) -> None:
        await asyncio.sleep(SLOW_CALL_SECONDS)

    monkeypatch.setattr(batch.evaluator, "evaluate", never_ends)

    async def execution_for(_selections, _vector_store_connection_id):
        return batch

    await setup.rescored(finished, execution_for)
    await asyncio.sleep(0.05)
    cancelled = await cancel_experiment(setup.registry, setup.store, finished.experiment_id)

    assert cancelled.status is JobStatus.COMPLETED
    assert cancelled.rescore_error == RESCORE_CANCELLED_REASON
    assert cancelled.scorecards == scorecards
    assert all(run.evaluation is not None for case in cancelled.cases for run in case.runs)


async def test_only_a_running_experiment_can_be_cancelled(tmp_path):
    setup = ExperimentSetup(tmp_path)
    finished = await wait_for_experiment(await setup.submitted(answer_seconds=0))
    await asyncio.sleep(0.01)

    with pytest.raises(ExperimentNotRunningError):
        await cancel_experiment(setup.registry, setup.store, finished.experiment_id)
    with pytest.raises(UnknownExperimentError):
        await cancel_experiment(setup.registry, setup.store, "missing")


async def test_a_cancel_during_the_final_save_keeps_the_result(tmp_path, monkeypatch):
    setup = ExperimentSetup(tmp_path)
    save_started = asyncio.Event()
    save = type(setup.store).save

    async def slow_save(store, experiment) -> None:
        if experiment.summary.status == JobStatus.COMPLETED:
            save_started.set()
            await asyncio.sleep(0.05)
        await save(store, experiment)

    monkeypatch.setattr(type(setup.store), "save", slow_save)
    experiment = await setup.submitted(answer_seconds=0)
    await save_started.wait()

    cancelled = await cancel_experiment(setup.registry, setup.store, experiment.experiment_id)

    assert cancelled.status is JobStatus.COMPLETED
    stored = await load_experiment(JobRegistry(), setup.store, experiment.experiment_id)
    assert stored.status is JobStatus.COMPLETED


async def test_a_cancel_during_the_final_scoring_keeps_the_result(tmp_path, monkeypatch):
    setup = ExperimentSetup(tmp_path)
    scoring_started = threading.Event()
    finished_scoring = jobs_service._finished_scoring  # pyright: ignore[reportPrivateUsage]

    def slow_scoring(experiment, execution):
        scoring_started.set()
        time.sleep(0.05)
        return finished_scoring(experiment, execution)

    monkeypatch.setattr(jobs_service, "_finished_scoring", slow_scoring)
    experiment = await setup.submitted(answer_seconds=0)
    await asyncio.to_thread(scoring_started.wait, 5)

    cancelled = await cancel_experiment(setup.registry, setup.store, experiment.experiment_id)
    stored = await load_experiment(JobRegistry(), setup.store, experiment.experiment_id)

    assert cancelled.status is JobStatus.COMPLETED
    assert len(stored.scorecards) == 2


@pytest.mark.parametrize("is_judged", [True, False])
async def test_a_cancelled_experiment_names_no_winner_until_a_rescore(tmp_path, is_judged):
    setup = ExperimentSetup(tmp_path)
    experiment = await setup.submitted(answer_seconds=SLOW_CALL_SECONDS)
    await wait_for_a_finished_answer(experiment)
    cancelled = await cancel_experiment(setup.registry, setup.store, experiment.experiment_id)
    cancelled.correctness_judge_configured = is_judged

    verdict = build_experiment_report(cancelled, tie_break=TieBreak.LATENCY).verdict

    assert verdict.best_contender_id is None
    assert verdict.balanced_contender_id is None
    assert [row.quality for row in verdict.rows] == [None, None]


async def test_a_rename_during_the_final_save_is_saved(tmp_path, monkeypatch):
    setup = ExperimentSetup(tmp_path)
    save_started = asyncio.Event()
    save = type(setup.store).save

    async def slow_save(store, experiment) -> None:
        save_started.set()
        await asyncio.sleep(0.02)
        await save(store, experiment)

    monkeypatch.setattr(type(setup.store), "save", slow_save)
    experiment = await setup.submitted(answer_seconds=0)
    await save_started.wait()

    await rename_experiment(setup.registry, setup.store, experiment.experiment_id, "Renamed late")
    await wait_for_experiment(experiment)

    stored = await load_experiment(JobRegistry(), setup.store, experiment.experiment_id)
    assert stored.name == "Renamed late"


async def test_a_reserved_experiment_takes_no_new_name_and_no_delete(tmp_path):
    setup = ExperimentSetup(tmp_path)
    finished = await wait_for_experiment(await setup.submitted(answer_seconds=0))
    await asyncio.sleep(0.01)

    with setup.registry.reserved(finished.experiment_id):
        with pytest.raises(ExperimentStillRunningError):
            await rename_experiment(setup.registry, setup.store, finished.experiment_id, "Lost")
        with pytest.raises(ExperimentStillRunningError):
            await delete_experiment(setup.registry, setup.store, finished.experiment_id)

    assert finished.name != "Lost"


def test_the_route_refuses_an_experiment_that_does_not_run(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    harness.language_model = ConcurrencyCountingLanguageModel(call_seconds=SLOW_CALL_SECONDS)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submission = client.post("/experiments", json=demo_experiment_request())
        path = f"/experiments/{submission.json()['experiment_id']}/cancel"
        cancelled = client.post(path)
        repeated = client.post(path)
        missing = client.post("/experiments/missing/cancel")

    assert cancelled.status_code == 200, cancelled.text
    assert cancelled.json()["status"] == "cancelled"
    assert repeated.status_code == 409
    assert missing.status_code == 404
