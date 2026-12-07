import asyncio
from collections import OrderedDict
from collections.abc import Coroutine
from functools import partial
from typing import TypeVar

from rag_server.application.dataset_generation.schemas import DatasetGeneration
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.schemas import Experiment, JobStatus
from rag_server.logging_config import get_logger

MAX_COMPLETED_JOBS = 50

TrackedJob = TypeVar("TrackedJob", Experiment, DatasetGeneration)

logger = get_logger(__name__)


class JobRegistry[TrackedJob: (Experiment, DatasetGeneration)]:
    def __init__(self) -> None:
        self._jobs: OrderedDict[str, TrackedJob] = OrderedDict()
        self._running_tasks: set[asyncio.Task[None]] = set()
        self._running_job_ids: set[str] = set()

    def get(self, job_id: str) -> TrackedJob:
        job = self._jobs.get(job_id)
        if job is None:
            raise UnknownJobError(job_id)
        return job

    def tracked_jobs(self) -> tuple[TrackedJob, ...]:
        return tuple(self._jobs.values())

    def track(self, job: TrackedJob, work: Coroutine[object, object, None]) -> None:
        job_id = _tracked_job_id(job)
        self._jobs[job_id] = job
        self._evict_oldest_finished_jobs()
        task = asyncio.get_running_loop().create_task(work)
        self._running_tasks.add(task)
        self._running_job_ids.add(job_id)
        task.add_done_callback(self._running_tasks.discard)
        task.add_done_callback(partial(_forget_running_job, self._running_job_ids, job_id))
        task.add_done_callback(partial(_log_task_failure, job_id))

    async def cancel_running(self) -> None:
        for task in self._running_tasks:
            task.cancel()
        await asyncio.gather(*self._running_tasks, return_exceptions=True)

    def _evict_oldest_finished_jobs(self) -> None:
        while len(self._jobs) > MAX_COMPLETED_JOBS:
            oldest_job_id, oldest_job = next(iter(self._jobs.items()))
            # A job is gone from memory only after its task ends, so its final save has landed.
            is_finished = (
                oldest_job.status in (JobStatus.COMPLETED, JobStatus.FAILED)
                and oldest_job_id not in self._running_job_ids
            )
            if not is_finished:
                break
            self._jobs.popitem(last=False)


def _tracked_job_id(job: Experiment | DatasetGeneration) -> str:
    if isinstance(job, Experiment):
        return job.experiment_id
    return job.generation_id


def _forget_running_job(running_job_ids: set[str], job_id: str, _task: asyncio.Task[None]) -> None:
    running_job_ids.discard(job_id)


def _log_task_failure(job_id: str, task: asyncio.Task[None]) -> None:
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        logger.error("job_task_failed", job_id=job_id, error=repr(error))
