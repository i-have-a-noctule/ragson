from typing import Protocol

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel


class ProgressUpdate(FrozenModel):
    step: str
    done: int = Field(ge=0)
    total: int = Field(ge=0)


class ProgressListener(Protocol):
    def __call__(self, update: ProgressUpdate) -> None: ...


def ignore_progress(update: ProgressUpdate) -> None:
    return None
