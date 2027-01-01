import asyncio
from collections import OrderedDict
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager
from functools import partial
from typing import TypeVar

from ragson_server.application.jobs.errors import UnknownJobError
from ragson_server.application.jobs.schemas import Experiment, JobStatus
from ragson_server.application.testset_generation.schemas import TestsetGeneration
from ragson_server.logging_config import get_logger

MAX_COMPLETED_JOBS = 50
SETTLED_STATUSES = frozenset({JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED})

TrackedJob = TypeVar("TrackedJob", Experiment, TestsetGeneration)

logger = get_logger(__name__)


class JobRegistry[TrackedJob: (Experiment, TestsetGeneration)]:
    def __init__(self) -> None:
        self._jobs: OrderedDict[str, TrackedJob] = OrderedDict()
        self._running_tasks: dict[str, asyncio.Task[None]] = {}
        self._cancel_requested_job_ids: set[str] = set()
        self._reserved_job_ids: set[str] = set()

    def get(self, job_id: str) -> TrackedJob:
        job = self._jobs.get(job_id)
        if job is None:
            raise UnknownJobError(job_id)
        return job

    @property
    def has_running(self) -> bool:
        return bool(self._running_tasks or self._reserved_job_ids)

    def is_running(self, job_id: str) -> bool:
        return job_id in self._running_tasks or job_id in self._reserved_job_ids

    def is_tracked(self, job_id: str) -> bool:
        return job_id in self._jobs

    def is_reserved(self, job_id: str) -> bool:
        return job_id in self._reserved_job_ids

    def is_cancel_requested(self, job_id: str) -> bool:
        return job_id in self._cancel_requested_job_ids

    async def cancel(self, job_id: str) -> bool:
        """Cancels a running job and returns after it settled; False when the job does not run."""
        task = self._running_tasks.get(job_id)
        if task is None:
            return False
        self._cancel_requested_job_ids.add(job_id)
        task.cancel()
        await asyncio.wait([task])
        return True

    @contextmanager
    def reserved(self, job_id: str) -> Iterator[None]:
        """Holds the place of a job while its request still awaits, so a second one is refused."""
        self._reserved_job_ids.add(job_id)
        try:
            yield
        finally:
            self._reserved_job_ids.discard(job_id)

    def forget(self, job_id: str) -> None:
        self._jobs.pop(job_id, None)

    def tracked_jobs(self) -> tuple[TrackedJob, ...]:
        return tuple(self._jobs.values())

    def track(self, job: TrackedJob, work: Coroutine[object, object, None]) -> None:
        job_id = _tracked_job_id(job)
        self._jobs[job_id] = job
        self._evict_oldest_finished_jobs()
        task = asyncio.get_running_loop().create_task(work)
        self._running_tasks[job_id] = task
        task.add_done_callback(partial(self._forget_running_job, job_id))
        task.add_done_callback(partial(_log_task_failure, job_id))

    async def cancel_running(self) -> None:
        running_tasks = tuple(self._running_tasks.values())
        for task in running_tasks:
            task.cancel()
        await asyncio.gather(*running_tasks, return_exceptions=True)

    def _evict_oldest_finished_jobs(self) -> None:
        while len(self._jobs) > MAX_COMPLETED_JOBS:
            oldest_job_id, oldest_job = next(iter(self._jobs.items()))
            is_finished_and_saved = (
                oldest_job.status in SETTLED_STATUSES and oldest_job_id not in self._running_tasks
            )
            if not is_finished_and_saved:
                break
            self._jobs.popitem(last=False)

    def _forget_running_job(self, job_id: str, _task: asyncio.Task[None]) -> None:
        self._running_tasks.pop(job_id, None)
        self._cancel_requested_job_ids.discard(job_id)


def _tracked_job_id(job: Experiment | TestsetGeneration) -> str:
    if isinstance(job, Experiment):
        return job.experiment_id
    return job.generation_id


def _log_task_failure(job_id: str, task: asyncio.Task[None]) -> None:
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        logger.error("job_task_failed", job_id=job_id, error=repr(error))
