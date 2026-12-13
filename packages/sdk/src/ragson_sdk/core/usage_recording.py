from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar

from ragson_sdk.core.schemas import ModelUsage


class UsageRecorder:
    """Sums the model usage of a run as it happens, so a run that fails still reports it."""

    def __init__(self) -> None:
        self._total = ModelUsage()

    def add(self, usage: ModelUsage) -> None:
        self._total = self._total.plus(usage)

    @property
    def total(self) -> ModelUsage:
        return self._total


_active_recorder: ContextVar[UsageRecorder | None] = ContextVar(
    "active_usage_recorder", default=None
)


@contextmanager
def recording_usage() -> Generator[UsageRecorder, None, None]:
    recorder = UsageRecorder()
    token = _active_recorder.set(recorder)
    try:
        yield recorder
    finally:
        _active_recorder.reset(token)


def record_usage(usage: ModelUsage) -> None:
    recorder = _active_recorder.get()
    if recorder is not None:
        recorder.add(usage)
