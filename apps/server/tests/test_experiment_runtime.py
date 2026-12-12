import asyncio
import contextvars
import threading

from ragson_server.application.jobs.runtime import (
    ConnectionGates,
    ExperimentRuntime,
    run_in_worker,
)

REQUEST_LABEL: contextvars.ContextVar[str] = contextvars.ContextVar("request_label")


async def test_a_run_takes_each_connection_gate_once_even_when_a_connection_repeats():
    gates = ConnectionGates(runs_per_connection=1)
    second_run_entered = asyncio.Event()

    async def second_run() -> None:
        async with gates.hold(["a"]):
            second_run_entered.set()

    async with gates.hold(["b", "a", "a"]):
        waiting_run = asyncio.create_task(second_run())
        await asyncio.sleep(0.05)
        is_second_run_blocked = not second_run_entered.is_set()
    await asyncio.wait_for(waiting_run, timeout=1)

    assert is_second_run_blocked
    assert second_run_entered.is_set()


async def test_two_runs_that_share_connections_in_opposite_order_do_not_deadlock():
    gates = ConnectionGates(runs_per_connection=1)

    async def hold_briefly(connection_ids: list[str]) -> None:
        async with gates.hold(connection_ids):
            await asyncio.sleep(0.01)

    await asyncio.wait_for(
        asyncio.gather(*(hold_briefly(["a", "b"]), hold_briefly(["b", "a"])) * 5), timeout=2
    )


async def test_work_in_the_experiment_pool_keeps_the_caller_context():
    runtime = ExperimentRuntime.build(worker_threads=4, runs_per_connection=1)
    REQUEST_LABEL.set("experiment-1")

    def label_and_thread() -> tuple[str, str]:
        return REQUEST_LABEL.get(), threading.current_thread().name

    label, thread_name = await run_in_worker(runtime, label_and_thread)
    runtime.shutdown()

    assert label == "experiment-1"
    assert thread_name.startswith("experiment")
