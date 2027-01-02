import asyncio
from collections.abc import Awaitable, Callable, Sequence
from contextlib import AbstractAsyncContextManager

from ragson_sdk.core.errors import (
    ProviderAccountPausedError,
    ProviderPlanLimitError,
    ProviderRateLimitError,
)
from ragson_server.agents.cancellation import keep_cancellation

RateLimitWaitListener = Callable[[float, int], None]
# Holds a slot of the provider connection, shared with every experiment on it.
CallGate = Callable[[], AbstractAsyncContextManager[None]]


async def with_rate_limit_waits[Result](
    call: Callable[[], Awaitable[Result]],
    *,
    wait_seconds: Sequence[float],
    on_wait: RateLimitWaitListener,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> Result:
    """Runs the call again after each wait while the provider refuses it for its rate limit.

    The provider retries of one call are seconds long; a small plan needs minutes, so a batch waits
    here. Every other error leaves at once, and so does a plan limit that lasts hours.
    """
    for attempt, seconds in enumerate(wait_seconds, start=1):
        try:
            return await call()
        except ProviderRateLimitError as error:
            if _lasts_hours(error):
                raise
            on_wait(seconds, attempt)
            await sleep(seconds)
    return await call()


def _lasts_hours(error: ProviderRateLimitError) -> bool:
    if isinstance(error, ProviderPlanLimitError):
        return not error.may_clear_soon
    return isinstance(error, ProviderAccountPausedError)


async def gated_call[Result](call_gate: CallGate, call: Callable[[], Awaitable[Result]]) -> Result:
    """Runs one call inside the gate, so a wait between two calls never holds a slot."""
    async with call_gate():
        return await keep_cancellation(call())
