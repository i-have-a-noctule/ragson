import threading
from datetime import UTC, datetime

from ragson_server.application.infrastructure.errors import DatabaseCopyInProgressError
from ragson_server.application.infrastructure.schemas import AppDataCopyCounts, DatabaseCopyStatus


class DatabaseCopyTracker:
    def __init__(self) -> None:
        self._latest: DatabaseCopyStatus | None = None
        self._lock = threading.Lock()

    def latest(self) -> DatabaseCopyStatus | None:
        with self._lock:
            return self._latest

    def ensure_idle(self) -> None:
        with self._lock:
            self._ensure_idle()

    def start(self, source_connection_id: str, target_connection_id: str) -> None:
        with self._lock:
            self._ensure_idle()
            self._latest = DatabaseCopyStatus(
                source_connection_id=source_connection_id,
                target_connection_id=target_connection_id,
                state="running",
                started_at=datetime.now(UTC),
            )

    def finish(self, counts: AppDataCopyCounts) -> None:
        with self._lock:
            if self._latest is None:
                return
            self._latest = self._latest.model_copy(
                update={
                    "state": "succeeded",
                    "testsets_copied": counts.testsets_copied,
                    "experiments_copied": counts.experiments_copied,
                    "prompts_copied": counts.prompts_copied,
                    "evaluators_copied": counts.evaluators_copied,
                    "judge_prompts_copied": counts.judge_prompts_copied,
                    "chunk_contexts_copied": counts.chunk_contexts_copied,
                    "finished_at": datetime.now(UTC),
                }
            )

    def fail(self, error: str) -> None:
        with self._lock:
            if self._latest is None:
                return
            self._latest = self._latest.model_copy(
                update={"state": "failed", "error": error, "finished_at": datetime.now(UTC)}
            )

    def _ensure_idle(self) -> None:
        latest_copy = self._latest
        if latest_copy is not None and latest_copy.state == "running":
            raise DatabaseCopyInProgressError(
                source_connection_id=latest_copy.source_connection_id,
                target_connection_id=latest_copy.target_connection_id,
            )
