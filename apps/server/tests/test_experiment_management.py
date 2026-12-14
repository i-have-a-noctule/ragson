import asyncio
from pathlib import Path
from typing import override

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from ragson_server.application.jobs.errors import ExperimentStillRunningError
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import (
    EXPERIMENT_NAME_MAXIMUM_LENGTH,
    Experiment,
    JobStatus,
)
from ragson_server.application.jobs.service import (
    delete_experiment,
    list_experiment_summaries,
    load_experiment,
    rename_experiment,
    stored_experiment,
)
from ragson_server.composition import get_experiments_registry
from ragson_server.infrastructure.app_database.errors import UnknownExperimentError
from tests.conftest import TestHarness, build_harness, connected_app_database
from tests.test_api_e2e import make_client
from tests.test_jobs_registry import finished_experiment


class EverythingRunningRegistry(JobRegistry[Experiment]):
    @override
    def is_running(self, job_id: str) -> bool:
        return True


async def saved_experiment(harness: TestHarness) -> Experiment:
    experiment = finished_experiment(JobStatus.COMPLETED)
    await harness.app_database.experiments.save(stored_experiment(experiment))
    return experiment


def experiments_client(tmp_path: Path) -> tuple[TestClient, TestHarness]:
    return make_client(tmp_path, harness=build_harness(tmp_path))


async def test_delete_removes_a_saved_experiment(tmp_path):
    client, harness = experiments_client(tmp_path)
    experiment = await saved_experiment(harness)
    with client:
        deleted = client.delete(f"/experiments/{experiment.experiment_id}")
        read_after = client.get(f"/experiments/{experiment.experiment_id}")
        summaries = client.get("/experiments").json()

    assert deleted.status_code == 204, deleted.text
    assert read_after.status_code == 404
    assert summaries == []


def test_delete_of_an_unknown_experiment_is_not_found(tmp_path):
    client, _ = experiments_client(tmp_path)
    with client:
        response = client.delete("/experiments/absent")

    assert response.status_code == 404


async def test_delete_of_a_running_experiment_is_a_conflict(tmp_path):
    client, harness = experiments_client(tmp_path)
    experiment = await saved_experiment(harness)
    client.app.dependency_overrides[get_experiments_registry] = EverythingRunningRegistry
    with client:
        response = client.delete(f"/experiments/{experiment.experiment_id}")

    assert response.status_code == 409
    assert "still running" in response.json()["detail"]
    assert await harness.app_database.experiments.get(experiment.experiment_id)


async def test_batch_delete_reports_a_missing_experiment_and_deletes_the_rest(tmp_path):
    client, harness = experiments_client(tmp_path)
    first, second = await saved_experiment(harness), await saved_experiment(harness)
    with client:
        single_missing = client.delete("/experiments/absent")
        response = client.post(
            "/experiments/batch-delete",
            json={"experiment_ids": [first.experiment_id, "absent", second.experiment_id]},
        )
        summaries = client.get("/experiments").json()

    assert response.status_code == 200, response.text
    assert response.json() == {
        "deleted": [first.experiment_id, second.experiment_id],
        "failures": [{"id": "absent", "detail": single_missing.json()["detail"]}],
    }
    assert summaries == []


def test_batch_delete_rejects_an_empty_or_repeated_experiment_list(tmp_path):
    client, _ = experiments_client(tmp_path)
    with client:
        empty = client.post("/experiments/batch-delete", json={"experiment_ids": []})
        repeated = client.post("/experiments/batch-delete", json={"experiment_ids": ["a", "a"]})

    assert empty.status_code == 422
    assert repeated.status_code == 422


async def test_rename_trims_and_saves_the_new_name(tmp_path):
    client, harness = experiments_client(tmp_path)
    experiment = await saved_experiment(harness)
    with client:
        response = client.patch(
            f"/experiments/{experiment.experiment_id}", json={"name": "  Rerank sweep  "}
        )
        read_after = client.get(f"/experiments/{experiment.experiment_id}").json()
        (summary,) = client.get("/experiments").json()

    assert response.status_code == 200, response.text
    assert response.json()["name"] == "Rerank sweep"
    assert read_after["name"] == "Rerank sweep"
    assert summary["name"] == "Rerank sweep"


async def test_rename_rejects_a_blank_or_too_long_name_and_an_unknown_experiment(tmp_path):
    client, harness = experiments_client(tmp_path)
    experiment = await saved_experiment(harness)
    with client:
        blank = client.patch(f"/experiments/{experiment.experiment_id}", json={"name": "   "})
        too_long = client.patch(
            f"/experiments/{experiment.experiment_id}",
            json={"name": "x" * (EXPERIMENT_NAME_MAXIMUM_LENGTH + 1)},
        )
        unknown = client.patch("/experiments/absent", json={"name": "Renamed"})

    assert blank.status_code == 422
    assert too_long.status_code == 422
    assert unknown.status_code == 404
    assert (
        await harness.app_database.experiments.get(experiment.experiment_id)
    ).summary.name == "Tracked"


async def test_a_running_experiment_takes_a_new_name_but_cannot_be_deleted(tmp_path):
    store = build_harness(tmp_path).app_database.experiments
    registry: JobRegistry[Experiment] = JobRegistry()
    experiment = finished_experiment(JobStatus.RUNNING)
    release = asyncio.Event()
    registry.track(experiment, release.wait())

    renamed = await rename_experiment(registry, store, experiment.experiment_id, "Renamed live")
    with pytest.raises(ExperimentStillRunningError):
        await delete_experiment(registry, store, experiment.experiment_id)
    release.set()
    await asyncio.sleep(0)

    assert renamed is experiment
    assert experiment.name == "Renamed live"


async def test_deleting_a_finished_tracked_experiment_forgets_it(tmp_path):
    store = build_harness(tmp_path).app_database.experiments
    registry: JobRegistry[Experiment] = JobRegistry()
    experiment = finished_experiment(JobStatus.COMPLETED)
    await store.save(stored_experiment(experiment))
    registry.track(experiment, asyncio.sleep(0))
    await asyncio.sleep(0.01)

    await delete_experiment(registry, store, experiment.experiment_id)

    assert await list_experiment_summaries(registry, store, limit=10) == []
    with pytest.raises(UnknownExperimentError):
        await load_experiment(registry, store, experiment.experiment_id)


async def test_a_row_saved_before_contender_names_lists_none(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    engine = create_engine(f"sqlite:///{database_path}")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE experiments (experiment_id TEXT PRIMARY KEY, name TEXT NOT NULL, "
                "testset_id TEXT NOT NULL, testset_name TEXT, knowledge_base_id TEXT, "
                "status TEXT NOT NULL, strategies TEXT NOT NULL, created_at TEXT NOT NULL, "
                "finished_at TEXT, payload TEXT NOT NULL)"
            )
        )
        connection.execute(
            text(
                "INSERT INTO experiments (experiment_id, name, testset_id, status, strategies, "
                "created_at, payload) VALUES ('old', 'Old', 'demo', 'completed', '[\"simple\"]', "
                "'2026-01-01T00:00:00+00:00', '{}')"
            )
        )
    engine.dispose()

    (summary,) = await connected_app_database(database_path).experiments.list_summaries(limit=10)

    assert summary.contender_names == ()
