from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import partial

import pytest

from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError
from ragson_server.agents.testset_generation.provider_waits import (
    gated_call,
    with_rate_limit_waits,
)

WAIT_SECONDS = (15.0, 30.0, 60.0)


class ScriptedCall:
    """Fails with each scripted error in turn, then answers."""

    def __init__(self, *errors: Exception) -> None:
        self._errors = list(errors)
        self.calls = 0

    async def __call__(self) -> str:
        self.calls += 1
        if self._errors:
            raise self._errors.pop(0)
        return "answer"


class RecordedWaits:
    def __init__(self) -> None:
        self.waits: list[tuple[float, int]] = []
        self.slept: list[float] = []

    def on_wait(self, seconds: float, attempt: int) -> None:
        self.waits.append((seconds, attempt))

    async def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)


async def test_a_rate_limited_call_waits_longer_each_time_then_answers():
    call = ScriptedCall(ProviderRateLimitError("slow down"), ProviderRateLimitError("slow down"))
    recorded = RecordedWaits()

    answer = await with_rate_limit_waits(
        call, wait_seconds=WAIT_SECONDS, on_wait=recorded.on_wait, sleep=recorded.sleep
    )

    assert answer == "answer"
    assert call.calls == 3
    assert recorded.waits == [(15.0, 1), (30.0, 2)]
    assert recorded.slept == [15.0, 30.0]


async def test_the_rate_limit_after_the_last_wait_fails_the_call():
    call = ScriptedCall(*[ProviderRateLimitError("slow down") for _ in range(4)])
    recorded = RecordedWaits()

    with pytest.raises(ProviderRateLimitError):
        await with_rate_limit_waits(
            call, wait_seconds=WAIT_SECONDS, on_wait=recorded.on_wait, sleep=recorded.sleep
        )

    assert call.calls == 4
    assert recorded.slept == list(WAIT_SECONDS)


async def test_an_authentication_error_leaves_without_a_wait():
    call = ScriptedCall(ProviderAuthenticationError("the key was rejected"))
    recorded = RecordedWaits()

    with pytest.raises(ProviderAuthenticationError):
        await with_rate_limit_waits(
            call, wait_seconds=WAIT_SECONDS, on_wait=recorded.on_wait, sleep=recorded.sleep
        )

    assert call.calls == 1
    assert recorded.waits == []


async def test_no_waits_runs_the_call_once():
    call = ScriptedCall(ProviderRateLimitError("slow down"))

    with pytest.raises(ProviderRateLimitError):
        await with_rate_limit_waits(call, wait_seconds=(), on_wait=RecordedWaits().on_wait)

    assert call.calls == 1


class CountingGate:
    def __init__(self) -> None:
        self.entries = 0
        self.held = 0
        self.held_while_waiting: list[int] = []

    @asynccontextmanager
    async def hold(self) -> AsyncIterator[None]:
        self.entries += 1
        self.held += 1
        try:
            yield
        finally:
            self.held -= 1

    async def sleep(self, seconds: float) -> None:
        self.held_while_waiting.append(self.held)


async def test_a_wait_between_two_calls_holds_no_slot_of_the_gate():
    gate = CountingGate()
    call = ScriptedCall(ProviderRateLimitError("slow down"))

    answer = await with_rate_limit_waits(
        partial(gated_call, gate.hold, call),
        wait_seconds=WAIT_SECONDS,
        on_wait=RecordedWaits().on_wait,
        sleep=gate.sleep,
    )

    assert answer == "answer"
    assert gate.entries == 2
    assert gate.held_while_waiting == [0]
