import asyncio
import contextvars
from collections.abc import AsyncIterator, Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import dataclass
from functools import partial

EXPERIMENT_THREAD_NAME_PREFIX = "experiment"


class ConnectionGates:
    """Bounds the runs in flight per provider connection, across every experiment."""

    def __init__(self, *, runs_per_connection: int) -> None:
        self._runs_per_connection = runs_per_connection
        self._gates: dict[str, asyncio.Semaphore] = {}

    @asynccontextmanager
    async def hold(self, connection_ids: Iterable[str]) -> AsyncIterator[None]:
        async with AsyncExitStack() as stack:
            # A fixed order stops two runs that share connections from waiting on each other.
            for connection_id in sorted(set(connection_ids)):
                await stack.enter_async_context(self._gate(connection_id))
            yield

    def _gate(self, connection_id: str) -> asyncio.Semaphore:
        if connection_id not in self._gates:
            self._gates[connection_id] = asyncio.Semaphore(self._runs_per_connection)
        return self._gates[connection_id]


@dataclass(frozen=True)
class ExperimentRuntime:
    executor: ThreadPoolExecutor
    connection_gates: ConnectionGates

    @classmethod
    def build(cls, *, worker_threads: int, runs_per_connection: int) -> "ExperimentRuntime":
        return cls(
            executor=ThreadPoolExecutor(
                max_workers=worker_threads, thread_name_prefix=EXPERIMENT_THREAD_NAME_PREFIX
            ),
            connection_gates=ConnectionGates(runs_per_connection=runs_per_connection),
        )

    def shutdown(self) -> None:
        self.executor.shutdown(wait=False, cancel_futures=True)


async def run_in_worker[ResultT, **ParametersT](
    runtime: ExperimentRuntime,
    function: Callable[ParametersT, ResultT],
    *arguments: ParametersT.args,
    **keyword_arguments: ParametersT.kwargs,
) -> ResultT:
    # The copied context carries the latency recorder and the tracing scope, as asyncio.to_thread.
    context = contextvars.copy_context()
    return await asyncio.get_running_loop().run_in_executor(
        runtime.executor, partial(context.run, function, *arguments, **keyword_arguments)
    )
