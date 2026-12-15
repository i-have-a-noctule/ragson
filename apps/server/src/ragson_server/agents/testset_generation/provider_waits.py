import asyncio
from collections.abc import Awaitable, Callable, Sequence

from ragson_sdk.core.errors import ProviderRateLimitError

RateLimitWaitListener = Callable[[float, int], None]


async def with_rate_limit_waits[Result](
    call: Callable[[], Awaitable[Result]],
    *,
    wait_seconds: Sequence[float],
    on_wait: RateLimitWaitListener,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> Result:
    """Runs the call again after each wait while the provider refuses it for its rate limit.

    The provider retries of one call are seconds long; a small plan needs minutes, so a batch waits
    here. Every other error, an authentication error included, leaves at once.
    """
    for attempt, seconds in enumerate(wait_seconds, start=1):
        try:
            return await call()
        except ProviderRateLimitError:
            on_wait(seconds, attempt)
            await sleep(seconds)
    return await call()
