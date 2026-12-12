import threading
from pathlib import Path

from ragson_server.application.knowledge_bases.schemas import (
    BootstrapSummary,
    KnowledgeBaseSyncState,
)


def available_knowledge_bases(knowledge_bases_directory: Path) -> list[str]:
    if not knowledge_bases_directory.is_dir():
        return []
    return sorted(
        path.name
        for path in knowledge_bases_directory.iterdir()
        if path.is_dir() and not path.name.startswith(".")
    )


class KnowledgeBaseBootstrapTracker:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state: KnowledgeBaseSyncState = "skipped"

    @property
    def state(self) -> KnowledgeBaseSyncState:
        with self._lock:
            return self._state

    def start(self) -> None:
        self._set("syncing")

    def finish(self, summary: BootstrapSummary) -> None:
        self._set("failed" if summary.failed else "ready")

    def fail(self) -> None:
        self._set("failed")

    def skip(self) -> None:
        self._set("skipped")

    def _set(self, state: KnowledgeBaseSyncState) -> None:
        with self._lock:
            self._state = state
