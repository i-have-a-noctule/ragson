import asyncio
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager
from functools import partial

from ragson_server.application.knowledge_base_drafts.schemas import (
    ACTIVE_DRAFT_STATUSES,
    KnowledgeBaseDraft,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


class KnowledgeBaseDraftRegistry:
    def __init__(self) -> None:
        self._drafts: dict[str, KnowledgeBaseDraft] = {}
        self._reserved_ids: set[str] = set()
        self._running_tasks: set[asyncio.Task[None]] = set()

    def get(self, knowledge_base_id: str) -> KnowledgeBaseDraft | None:
        return self._drafts.get(knowledge_base_id)

    def knowledge_base_ids(self) -> list[str]:
        return sorted({*self._drafts, *self._reserved_ids})

    def is_active(self, knowledge_base_id: str) -> bool:
        draft = self.get(knowledge_base_id)
        has_active_draft = draft is not None and draft.status in ACTIVE_DRAFT_STATUSES
        return has_active_draft or knowledge_base_id in self._reserved_ids

    @contextmanager
    def reserved(self, knowledge_base_id: str) -> Iterator[None]:
        """Holds the place of a draft while its request still awaits, so a second one is refused."""
        self._reserved_ids.add(knowledge_base_id)
        try:
            yield
        finally:
            self._reserved_ids.discard(knowledge_base_id)

    def register(self, draft: KnowledgeBaseDraft) -> None:
        self._drafts[draft.knowledge_base_id] = draft

    def track(self, draft: KnowledgeBaseDraft, work: Coroutine[object, object, None]) -> None:
        self.register(draft)
        task = asyncio.get_running_loop().create_task(work)
        self._running_tasks.add(task)
        task.add_done_callback(partial(_finish_task, self._running_tasks, draft.knowledge_base_id))

    async def cancel_running(self) -> None:
        for task in self._running_tasks:
            task.cancel()
        await asyncio.gather(*self._running_tasks, return_exceptions=True)

    def forget(self, knowledge_base_id: str) -> None:
        self._drafts.pop(knowledge_base_id, None)


def _finish_task(
    running_tasks: set[asyncio.Task[None]], knowledge_base_id: str, task: asyncio.Task[None]
) -> None:
    running_tasks.discard(task)
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        logger.error(
            "knowledge_base_draft_task_failed",
            knowledge_base_id=knowledge_base_id,
            error=repr(error),
        )
