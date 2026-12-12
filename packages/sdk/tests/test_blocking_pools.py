import asyncio
import threading

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import record_latency, recording_latency


async def test_a_busy_pool_does_not_delay_another_pool():
    release = threading.Event()
    long_call = asyncio.create_task(run_blocking(BlockingPool.LOCAL_MODEL, release.wait))
    await asyncio.sleep(0)

    thread_name = await asyncio.wait_for(
        run_blocking(BlockingPool.FILES_AND_CPU, _current_thread_name), timeout=1
    )

    release.set()
    assert await long_call
    assert thread_name.startswith(BlockingPool.FILES_AND_CPU.value)


async def test_a_blocking_call_records_into_the_latency_of_its_caller():
    with recording_latency() as recorder:
        await run_blocking(BlockingPool.FILES_AND_CPU, record_latency, "vector_search", 5.0)

    assert recorder.breakdown() == {"vector_search": 5.0}


def _current_thread_name() -> str:
    return threading.current_thread().name
