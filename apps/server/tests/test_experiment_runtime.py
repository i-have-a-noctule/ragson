import asyncio

from ragson_server.application.jobs.runtime import ConnectionGates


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
