import asyncio
from collections.abc import Awaitable, Callable
from time import monotonic

DEADLINE_SECONDS = 30.0
POLL_SECONDS = 0.1


async def wait_until(condition: Callable[[], Awaitable[bool]], *, waits_for: str) -> None:
    """Waits for a condition, never for a fixed time. `waits_for` names it in the failure."""
    deadline = monotonic() + DEADLINE_SECONDS
    while not await condition():
        if monotonic() > deadline:
            raise TimeoutError(f"{waits_for} did not happen in {DEADLINE_SECONDS} s")
        await asyncio.sleep(POLL_SECONDS)
