from collections.abc import Callable
from threading import Lock
from typing import Generic, TypeVar

ModelT = TypeVar("ModelT")


class LazyLoadedModel(Generic[ModelT]):
    def __init__(self, *, load: Callable[[], ModelT]) -> None:
        self._load = load
        self._model: ModelT | None = None
        self._lock = Lock()

    def get(self) -> ModelT:
        with self._lock:
            if self._model is None:
                self._model = self._load()
            return self._model
