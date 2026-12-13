import asyncio
from collections.abc import Coroutine
from contextlib import suppress


async def finish_before_cancel[ResultT](work: Coroutine[object, object, ResultT]) -> ResultT:
    """Runs work that must not stop halfway: a cancel waits for its end, then goes on."""
    task = asyncio.create_task(work)
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError as cancellation:
        # A second cancel must not leave the work behind either.
        while not task.done():
            with suppress(asyncio.CancelledError):
                await asyncio.wait([task])
        work_error = None if task.cancelled() else task.exception()
        raise cancellation from work_error


async def is_set_within(event: asyncio.Event, seconds: float) -> bool:
    try:
        await asyncio.wait_for(event.wait(), seconds)
    except TimeoutError:
        return False
    return True
