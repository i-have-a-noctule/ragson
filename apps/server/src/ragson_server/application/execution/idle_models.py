import asyncio
from collections.abc import Callable

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import is_set_within
from ragson_sdk.core.lazy_loading import release_idle_memory
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SWEEP_INTERVAL_SECONDS = 60.0


async def release_memory_while_idle(
    *, idle_seconds: float, is_measuring: Callable[[], bool], stop_requested: asyncio.Event
) -> None:
    """Never releases during an experiment: a reload would count in the latency it measures."""
    while not await is_set_within(stop_requested, SWEEP_INTERVAL_SECONDS):
        if is_measuring():
            continue
        # The one thread of this pool runs every inference, so no model is in use here.
        released_count = await run_blocking(
            BlockingPool.LOCAL_MODEL, release_idle_memory, idle_seconds
        )
        if released_count:
            logger.info("idle_memory_released", released=released_count)
