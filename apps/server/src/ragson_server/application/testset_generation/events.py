import asyncio
from collections import deque
from collections.abc import AsyncIterator
from uuid import uuid4

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.agents.testset_generation.schemas import GenerationEvent

MAXIMUM_KEPT_EVENTS = 200
EVENT_ID_SEPARATOR = "."


class NumberedEvent(FrozenModel):
    number: int
    event: GenerationEvent


class GenerationEvents:
    """The live activity of one generation: the last events, numbered, and their followers."""

    def __init__(self, *, capacity: int = MAXIMUM_KEPT_EVENTS) -> None:
        self._events: deque[NumberedEvent] = deque(maxlen=capacity)
        self._next_number = 1
        self._is_closed = False
        self._changed = asyncio.Event()
        # Numbers start at 1 again after a restart, so the id names the log it came from.
        self._log_id = uuid4().hex

    def event_id(self, numbered: NumberedEvent) -> str:
        return f"{self._log_id}{EVENT_ID_SEPARATOR}{numbered.number}"

    def number_after(self, last_event_id: str | None) -> int:
        """The number a follower starts after: 0 for an id of another log or no id."""
        log_id, _, number = (last_event_id or "").partition(EVENT_ID_SEPARATOR)
        is_this_log = log_id == self._log_id and number.isdigit()
        return int(number) if is_this_log else 0

    def add(self, event: GenerationEvent) -> None:
        self._events.append(NumberedEvent(number=self._next_number, event=event))
        self._next_number += 1
        self._wake_followers()

    def close(self) -> None:
        self._is_closed = True
        self._wake_followers()

    async def follow(self, *, after: int) -> AsyncIterator[NumberedEvent]:
        """Yields the kept events after `after`, then each new one, until the log closes."""
        last_number = after
        while True:
            # Taken before the read, so an event added while a follower yields still wakes it.
            changed = self._changed
            for numbered in [kept for kept in self._events if kept.number > last_number]:
                last_number = numbered.number
                yield numbered
            if self._is_closed:
                return
            await changed.wait()

    def _wake_followers(self) -> None:
        self._changed.set()
        self._changed = asyncio.Event()
