from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar


class PromptVersionRecorder:
    def __init__(self) -> None:
        self._version_by_prompt: dict[str, str] = {}

    def add(self, prompt_name: str, prompt_version: str) -> None:
        self._version_by_prompt[prompt_name] = prompt_version

    def versions(self) -> dict[str, str]:
        return dict(sorted(self._version_by_prompt.items()))


_active_recorder: ContextVar[PromptVersionRecorder | None] = ContextVar(
    "active_prompt_version_recorder", default=None
)


@contextmanager
def recording_prompt_versions() -> Generator[PromptVersionRecorder, None, None]:
    recorder = PromptVersionRecorder()
    token = _active_recorder.set(recorder)
    try:
        yield recorder
    finally:
        _active_recorder.reset(token)


def record_prompt_version(prompt_name: str, prompt_version: str) -> None:
    recorder = _active_recorder.get()
    if recorder is not None:
        recorder.add(prompt_name, prompt_version)
