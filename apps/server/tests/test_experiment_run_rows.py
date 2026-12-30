import pytest
from sqlalchemy import create_engine, inspect, text

from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.jobs import service as jobs_service
from ragson_server.application.jobs.audit import run_audit, without_stages
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import Experiment, RunStatus
from ragson_server.application.jobs.service import (
    ExperimentCheckpoint,
    load_experiment,
    load_experiment_to_audit,
    load_experiment_to_read,
    rename_experiment,
    stored_experiment,
    submit_experiment_job,
)
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.errors import (
    AppDatabaseError,
    UnknownExperimentError,
)
from ragson_server.infrastructure.app_database.schemas import StoredExperiment
from tests.conftest import TestHarness, build_harness, connected_app_database
from tests.test_jobs_registry import (
    TESTSET,
    experiment_execution,
    experiment_request,
    wait_for_experiment,
)

RunKey = tuple[int, int]


class SavedRunsStore:
    """Records which runs each save sends, and can refuse the save with a given position."""

    def __init__(self, store: ExperimentStore, *, refused_save: int | None = None) -> None:
        self._store = store
        self._refused_save = refused_save
        self.sent_runs: list[list[RunKey]] = []

    async def save(self, experiment: StoredExperiment) -> None:
        self.sent_runs.append([(run.case_position, run.run_position) for run in experiment.runs])
        if len(self.sent_runs) - 1 == self._refused_save:
            raise AppDatabaseError("database is locked")
        await self._store.save(experiment)


async def finished_run_of(harness: TestHarness, store: SavedRunsStore) -> Experiment:
    request = experiment_request("only", max_concurrent_runs=1)
    return await wait_for_experiment(
        submit_experiment_job(
            JobRegistry(),
            request,
            testset=TESTSET,
            knowledge_bases_directory=harness.settings.knowledge_bases_directory,
            execution=await experiment_execution(request, await harness.batch_execution()),
            store=store,
            leases=ClientLeases(),
        )
    )


def with_inline_runs(experiment: Experiment) -> StoredExperiment:
    """The shape that versions before the run rows wrote."""
    return StoredExperiment(
        summary=jobs_service.experiment_summary(experiment),
        payload_json=experiment.model_dump_json(),
    )


def running_experiment_of(finished: Experiment) -> Experiment:
    running = finished.model_copy(deep=True)
    for case_result in running.cases:
        case_result.runs[0].status = RunStatus.RUNNING
    return running


async def test_a_checkpoint_sends_only_the_answers_that_changed(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_service, "CHECKPOINT_INTERVAL_SECONDS", 0.0)
    harness = build_harness(tmp_path)
    finished = await finished_run_of(harness, SavedRunsStore(harness.app_database.experiments))
    experiment = running_experiment_of(finished)
    store = SavedRunsStore(harness.app_database.experiments)
    checkpoint = ExperimentCheckpoint(experiment, store)
    first_run, second_run = (case_result.runs[0] for case_result in experiment.cases)

    first_run.status = RunStatus.DONE
    await checkpoint.save_if_due()
    second_run.status = RunStatus.DONE
    await checkpoint.save_if_due()
    first_run.evaluation = None
    await checkpoint.save_if_due()

    assert store.sent_runs == [[(0, 0)], [(1, 0)], [(0, 0)]]


async def test_a_refused_checkpoint_sends_its_answers_again(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_service, "CHECKPOINT_INTERVAL_SECONDS", 0.0)
    harness = build_harness(tmp_path)
    experiment = await finished_run_of(harness, SavedRunsStore(harness.app_database.experiments))
    store = SavedRunsStore(harness.app_database.experiments, refused_save=0)
    checkpoint = ExperimentCheckpoint(experiment, store)

    await checkpoint.save_if_due()
    await checkpoint.save_if_due()
    await checkpoint.save_if_due()

    assert store.sent_runs == [[(0, 0), (1, 0)], [(0, 0), (1, 0)], []]


async def test_a_finished_experiment_reads_back_equal(tmp_path):
    harness = build_harness(tmp_path)
    experiment = await finished_run_of(harness, SavedRunsStore(harness.app_database.experiments))

    loaded = await load_experiment(
        JobRegistry(), harness.app_database.experiments, experiment.experiment_id
    )

    assert loaded == experiment


async def test_reading_an_experiment_leaves_out_only_the_stages(tmp_path):
    harness = build_harness(tmp_path)
    store = harness.app_database.experiments
    experiment = await finished_run_of(harness, SavedRunsStore(store))

    read = await load_experiment_to_read(JobRegistry(), store, experiment.experiment_id)

    assert experiment.cases[0].runs[0].result.trace
    assert read.model_dump_json() == without_stages(experiment).model_dump_json()


@pytest.mark.parametrize("has_inline_runs", [False, True])
async def test_the_audit_of_a_stored_answer_equals_the_audit_of_the_whole_experiment(
    tmp_path, has_inline_runs
):
    harness = build_harness(tmp_path)
    store = harness.app_database.experiments
    experiment = await finished_run_of(harness, SavedRunsStore(store))
    if has_inline_runs:
        await store.save(with_inline_runs(experiment))
    answer = {
        "case_id": experiment.cases[1].case.case_id,
        "contender_id": experiment.contenders[0].contender_id,
    }

    audited = await load_experiment_to_audit(
        JobRegistry(), store, experiment.experiment_id, **answer
    )

    assert run_audit(audited, **answer) == run_audit(experiment, **answer)
    assert run_audit(audited, **answer).stages


async def test_an_experiment_with_inline_answers_opens_and_moves_to_rows(tmp_path):
    harness = build_harness(tmp_path)
    store = harness.app_database.experiments
    experiment = await finished_run_of(harness, SavedRunsStore(store))
    await store.delete(experiment.experiment_id)
    await store.save(with_inline_runs(experiment))

    opened = await load_experiment(JobRegistry(), store, experiment.experiment_id)
    renamed = await rename_experiment(JobRegistry(), store, experiment.experiment_id, "Renamed")
    stored = await store.get(experiment.experiment_id)

    assert opened == experiment
    assert len(stored.runs) == len(experiment.cases)
    assert await load_experiment(JobRegistry(), store, experiment.experiment_id) == renamed


async def test_a_copy_keeps_the_run_rows_and_a_delete_removes_only_its_own(tmp_path):
    harness = build_harness(tmp_path)
    source = harness.app_database.experiments
    experiment = await finished_run_of(harness, SavedRunsStore(source))
    other = experiment.model_copy(update={"experiment_id": "other"})
    await source.save(stored_experiment(other))
    target = connected_app_database(tmp_path / "target.sqlite3").experiments
    async for copied in source.iter_all():
        await target.save(copied)

    await target.delete(experiment.experiment_id)

    with pytest.raises(UnknownExperimentError):
        await target.get(experiment.experiment_id)
    assert await target.get("other") == await source.get("other")
    assert (await target.get("other")).runs


async def test_a_full_save_replaces_the_run_rows_and_a_checkpoint_keeps_them(tmp_path):
    harness = build_harness(tmp_path)
    store = harness.app_database.experiments
    experiment = await finished_run_of(harness, SavedRunsStore(store))
    complete = await store.get(experiment.experiment_id)

    await store.save(complete.model_copy(update={"runs": (), "holds_only_changed_runs": True}))
    after_checkpoint = await store.get(experiment.experiment_id)
    await store.save(with_inline_runs(experiment))
    after_full_save = await store.get(experiment.experiment_id)

    assert after_checkpoint.runs == complete.runs
    assert after_full_save.runs == ()


async def test_a_database_from_before_the_run_rows_gets_the_empty_table(tmp_path):
    database_path = tmp_path / "old.sqlite3"
    connected_app_database(database_path)
    engine = create_engine(f"sqlite:///{database_path}")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE experiment_runs"))

    connected_app_database(database_path)

    assert inspect(engine).has_table("experiment_runs")
    engine.dispose()
