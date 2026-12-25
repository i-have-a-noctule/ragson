from collections.abc import Callable
from threading import Lock
from typing import TypeVar

# Two threads that import torch and transformers at once see half-loaded modules and fail.
LOCAL_MODEL_IMPORT_LOCK = Lock()

ModelT = TypeVar("ModelT")


class LazyLoadedModel[ModelT]:
    def __init__(self, *, load: Callable[[], ModelT]) -> None:
        self._load = load
        self._model: ModelT | None = None
        self._lock = Lock()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def get(self) -> ModelT:
        with self._lock:
            if self._model is None:
                self._model = self._load()
            return self._model
