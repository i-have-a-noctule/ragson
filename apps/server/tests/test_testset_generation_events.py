import asyncio
from datetime import UTC, datetime

from ragson_server.agents.testset_generation.schemas import GenerationEvent, GenerationEventKind
from ragson_server.application.testset_generation.events import GenerationEvents, NumberedEvent

FOLLOW_TIMEOUT_SECONDS = 5


def batch_event(kept: int) -> GenerationEvent:
    return GenerationEvent(
        kind=GenerationEventKind.BATCH_WRITTEN, at=datetime.now(UTC), kept=kept, dropped=0
    )


async def followed(events: GenerationEvents, *, after: int) -> list[NumberedEvent]:
    async with asyncio.timeout(FOLLOW_TIMEOUT_SECONDS):
        return [numbered async for numbered in events.follow(after=after)]


async def test_a_late_follower_gets_the_missed_events_then_the_new_ones_then_stops():
    events = GenerationEvents()
    events.add(batch_event(kept=1))
    follower = asyncio.create_task(followed(events, after=0))
    await asyncio.sleep(0)

    events.add(batch_event(kept=2))
    events.close()

    assert [numbered.number for numbered in await follower] == [1, 2]


async def test_a_reconnected_follower_starts_after_its_last_event():
    events = GenerationEvents()
    for kept in range(3):
        events.add(batch_event(kept=kept))
    events.close()

    assert [numbered.number for numbered in await followed(events, after=2)] == [3]


async def test_the_log_keeps_only_its_latest_events():
    events = GenerationEvents(capacity=2)
    for kept in range(3):
        events.add(batch_event(kept=kept))
    events.close()

    assert [numbered.number for numbered in await followed(events, after=0)] == [2, 3]


async def test_an_event_id_of_another_log_replays_the_whole_log():
    restarted = GenerationEvents()
    restarted.add(batch_event(kept=1))
    restarted.close()
    numbered = (await followed(restarted, after=0))[0]

    assert restarted.number_after(restarted.event_id(numbered)) == 1
    assert restarted.number_after(GenerationEvents().event_id(numbered)) == 0
    assert restarted.number_after(None) == 0
    assert restarted.number_after("not-an-id") == 0
