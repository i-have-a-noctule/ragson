import asyncio

import pytest

from ragson_sdk.core.lazy_loading import LazyLoadedModel
from ragson_server.application.execution import idle_models
from ragson_server.application.execution.idle_models import release_models_while_idle
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import Experiment, JobStatus
from tests.test_jobs_registry import finished_experiment

SEVERAL_SWEEPS_SECONDS = 0.1


class Weights:
    pass


async def sweep_for_a_moment(is_busy: bool) -> None:
    stop_requested = asyncio.Event()
    sweep = asyncio.create_task(
        release_models_while_idle(
            idle_seconds=0, is_busy=lambda: is_busy, stop_requested=stop_requested
        )
    )
    await asyncio.sleep(SEVERAL_SWEEPS_SECONDS)
    stop_requested.set()
    await sweep


@pytest.mark.parametrize("is_busy", [True, False])
async def test_an_idle_model_is_released_only_while_no_job_runs(
    monkeypatch: pytest.MonkeyPatch, is_busy: bool
):
    monkeypatch.setattr(idle_models, "SWEEP_INTERVAL_SECONDS", 0.01)
    model = LazyLoadedModel(load=Weights)
    model.get()

    await sweep_for_a_moment(is_busy)

    assert model.is_loaded is is_busy


async def test_a_registry_has_running_jobs_until_the_task_and_the_reservation_end():
    registry: JobRegistry[Experiment] = JobRegistry()
    task_may_end = asyncio.Event()
    experiment = finished_experiment(JobStatus.RUNNING)

    assert not registry.has_running
    with registry.reserved(experiment.experiment_id):
        assert registry.has_running
        registry.track(experiment, task_may_end.wait())
    assert registry.has_running

    task_may_end.set()
    async with asyncio.timeout(5):
        while registry.has_running:
            await asyncio.sleep(0)
