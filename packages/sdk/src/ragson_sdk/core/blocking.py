import asyncio
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from enum import StrEnum
from functools import partial
from typing import Final


class BlockingPool(StrEnum):
    LOCAL_MODEL = "local-model"
    FILES_AND_CPU = "files-and-cpu"
    SYNC_STORE = "sync-store"
    LONG_JOB = "long-job"


# The torch device lock serializes the local models, so more threads would only wait.
POOL_THREADS: Final[dict[BlockingPool, int]] = {
    BlockingPool.LOCAL_MODEL: 1,
    BlockingPool.FILES_AND_CPU: 4,
    BlockingPool.SYNC_STORE: 8,
    # Work of seconds or minutes, apart from the short calls that a request waits for.
    BlockingPool.LONG_JOB: 2,
}

_executors: dict[BlockingPool, ThreadPoolExecutor] = {}


def _executor_of(pool: BlockingPool) -> ThreadPoolExecutor:
    if pool not in _executors:
        _executors[pool] = ThreadPoolExecutor(
            max_workers=POOL_THREADS[pool], thread_name_prefix=pool.value
        )
    return _executors[pool]


async def run_blocking[ResultT, **ParametersT](
    pool: BlockingPool,
    function: Callable[ParametersT, ResultT],
    *arguments: ParametersT.args,
    **keyword_arguments: ParametersT.kwargs,
) -> ResultT:
    """Runs sync work in its pool. A cancel ends the await, but the thread runs to its end."""
    # The copied context carries the latency recorder and the tracing scope.
    call = partial(copy_context().run, function, *arguments, **keyword_arguments)
    return await asyncio.get_running_loop().run_in_executor(_executor_of(pool), call)


def shutdown_blocking_pools() -> None:
    for executor in _executors.values():
        executor.shutdown(wait=False, cancel_futures=True)
    _executors.clear()
