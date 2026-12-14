import asyncio

import pytest

from ragson_sdk.core.cancellation import finish_before_cancel, is_set_within


async def test_a_cancel_waits_for_the_end_of_the_work():
    release = asyncio.Event()
    finished: list[str] = []
    caller = asyncio.create_task(finish_before_cancel(_work(release, finished)))
    await asyncio.sleep(0)

    caller.cancel()
    await asyncio.sleep(0.01)
    caller.cancel()
    await asyncio.sleep(0.01)
    assert not caller.done()

    release.set()
    with pytest.raises(asyncio.CancelledError):
        await caller
    assert finished == ["work"]


async def test_the_result_and_the_error_of_the_work_reach_the_caller():
    release = asyncio.Event()
    release.set()

    assert await finish_before_cancel(_work(release, [])) == "done"
    with pytest.raises(RuntimeError, match="broken"):
        await finish_before_cancel(_broken_work())


async def test_an_event_wait_ends_at_the_signal_or_at_the_time_limit():
    event = asyncio.Event()
    assert not await is_set_within(event, 0.01)

    event.set()
    assert await is_set_within(event, 60)


async def _work(release: asyncio.Event, finished: list[str]) -> str:
    await release.wait()
    finished.append("work")
    return "done"


async def _broken_work() -> None:
    raise RuntimeError("broken")
