import ctypes
import gc
import sys
from collections.abc import Callable
from threading import Lock
from time import monotonic
from typing import Protocol, TypeVar
from weakref import WeakSet

GNU_C_LIBRARY = "libc.so.6"

# Two threads that import torch and transformers at once see half-loaded modules and fail.
LOCAL_MODEL_IMPORT_LOCK = Lock()

ModelT = TypeVar("ModelT")


class Releasable(Protocol):
    def release_if_idle(self, idle_seconds: float) -> bool: ...


_known_releasables: WeakSet[Releasable] = WeakSet()
_known_releasables_lock = Lock()


def register_releasable(releasable: Releasable) -> None:
    with _known_releasables_lock:
        _known_releasables.add(releasable)


class LazyLoadedModel[ModelT]:
    def __init__(self, *, load: Callable[[], ModelT]) -> None:
        self._load = load
        self._model: ModelT | None = None
        self._lock = Lock()
        self._last_used_at = monotonic()
        register_releasable(self)

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def get(self) -> ModelT:
        with self._lock:
            if self._model is None:
                self._model = self._load()
            self._last_used_at = monotonic()
            return self._model

    def release_if_idle(self, idle_seconds: float) -> bool:
        # A load can take minutes, and the caller runs on the only thread of the local models.
        if not self._lock.acquire(blocking=False):
            return False
        try:
            is_idle = monotonic() - self._last_used_at >= idle_seconds
            if self._model is None or not is_idle:
                return False
            self._model = None
            return True
        finally:
            self._lock.release()


def release_idle_memory(idle_seconds: float) -> int:
    """Drops what nobody used for a while. Run it on the pool of the local models."""
    with _known_releasables_lock:
        releasables = tuple(_known_releasables)
    released_count = sum(releasable.release_if_idle(idle_seconds) for releasable in releasables)
    if released_count:
        gc.collect()
    # Finished jobs free memory too, so the trim runs even when nothing was idle.
    _return_freed_memory()
    return released_count


def _return_freed_memory() -> None:
    if sys.platform != "linux":
        return
    # glibc keeps the freed memory in its heap, so the process stays large without a trim.
    try:
        ctypes.CDLL(GNU_C_LIBRARY).malloc_trim(0)
    except (OSError, AttributeError):
        return
