from collections.abc import Callable, Generator
from contextlib import contextmanager
from contextvars import ContextVar

_attempts_override: ContextVar[int | None] = ContextVar("model_call_attempts", default=None)


class CallAttempts:
    """Attempts per model call, read at call time: an active override first, then the default."""

    def __init__(self, *, default: Callable[[], int]) -> None:
        self._default = default

    def current(self) -> int:
        override = _attempts_override.get()
        return override if override is not None else self._default()

    @classmethod
    def fixed(cls, attempts: int) -> "CallAttempts":
        return cls(default=lambda: attempts)


@contextmanager
def overridden_call_attempts(attempts: int) -> Generator[None]:
    token = _attempts_override.set(attempts)
    try:
        yield
    finally:
        _attempts_override.reset(token)
