import asyncio
from collections.abc import Awaitable

from anyio import ClosedResourceError


async def keep_cancellation[ResultT](agent_run: Awaitable[ResultT]) -> ResultT:
    """Ends a cancelled agent run with CancelledError, as every other await does.

    Pydantic Graph closes its result stream when a cancel arrives, and a graph step that has not
    started yet then fails to send into it. That ClosedResourceError replaces the cancellation, so
    a server stop would read as a broken job.
    """
    try:
        return await agent_run
    except ClosedResourceError as error:
        task = asyncio.current_task()
        if task is None or not task.cancelling():
            raise
        raise asyncio.CancelledError from error
