import asyncio
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager
from functools import partial

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_server.application.indexes.schemas import IndexBuild, IndexStatus
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

BuildKey = tuple[str, str, str]


def build_key(knowledge_base_id: str, embedding_model: str, index_id: str) -> BuildKey:
    return (knowledge_base_id, embedding_model, index_id)


class IndexBuildRegistry:
    def __init__(self) -> None:
        self._builds: dict[BuildKey, IndexBuild] = {}
        self._reserved_keys: set[BuildKey] = set()
        self._running_tasks: set[asyncio.Task[None]] = set()

    @property
    def has_running(self) -> bool:
        return bool(self._running_tasks or self._reserved_keys)

    def get(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> IndexBuild | None:
        return self._builds.get(build_key(knowledge_base_id, embedding_model, index_id))

    def builds_for(
        self, knowledge_base_id: str, embedding_model: str, vector_store_connection_id: str
    ) -> list[IndexBuild]:
        return [
            build
            for (build_knowledge_base_id, build_embedding_model, _), build in self._builds.items()
            if build_knowledge_base_id == knowledge_base_id
            and build_embedding_model == embedding_model
            and build.vector_store_connection_id == vector_store_connection_id
        ]

    def embedding_models_for(
        self, knowledge_base_id: str, vector_store_connection_id: str
    ) -> set[str]:
        return {
            build.embedding_model
            for (build_knowledge_base_id, _, _), build in self._builds.items()
            if build_knowledge_base_id == knowledge_base_id
            and build.vector_store_connection_id == vector_store_connection_id
        }

    def is_building(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> bool:
        build = self.get(knowledge_base_id, embedding_model, index_id)
        is_reserved = build_key(knowledge_base_id, embedding_model, index_id) in self._reserved_keys
        return is_reserved or (build is not None and build.status is IndexStatus.BUILDING)

    def is_building_default(self, knowledge_base_id: str) -> bool:
        default_keys = {
            key
            for key in self._reserved_keys | self._builds.keys()
            if key[0] == knowledge_base_id and key[2] == DEFAULT_INDEX_ID
        }
        return any(self.is_building(*key) for key in default_keys)

    @contextmanager
    def reserved(
        self, knowledge_base_id: str, embedding_model: str, index_id: str
    ) -> Iterator[None]:
        """Refuses a build of this index while another change of it still awaits."""
        key = build_key(knowledge_base_id, embedding_model, index_id)
        self._reserved_keys.add(key)
        try:
            yield
        finally:
            self._reserved_keys.discard(key)

    def track(self, build: IndexBuild, work: Coroutine[object, object, None]) -> None:
        key = build_key(build.knowledge_base_id, build.embedding_model, build.index_id)
        self._builds[key] = build
        task = asyncio.get_running_loop().create_task(work)
        self._running_tasks.add(task)
        task.add_done_callback(partial(_finish_task, self._running_tasks, build.index_id))

    async def wait_for_running(self, timeout_seconds: float) -> None:
        if self._running_tasks:
            await asyncio.wait(set(self._running_tasks), timeout=timeout_seconds)

    async def cancel_running(self) -> None:
        for task in self._running_tasks:
            task.cancel()
        await asyncio.gather(*self._running_tasks, return_exceptions=True)

    def forget(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> None:
        self._builds.pop(build_key(knowledge_base_id, embedding_model, index_id), None)

    def is_building_any(self, knowledge_base_id: str) -> bool:
        return any(
            build.status is IndexStatus.BUILDING
            for (build_knowledge_base_id, _, _), build in self._builds.items()
            if build_knowledge_base_id == knowledge_base_id
        )

    def forget_knowledge_base(self, knowledge_base_id: str) -> None:
        self._builds = {
            key: build for key, build in self._builds.items() if key[0] != knowledge_base_id
        }


def _finish_task(
    running_tasks: set[asyncio.Task[None]], index_id: str, task: asyncio.Task[None]
) -> None:
    running_tasks.discard(task)
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        logger.error("index_build_task_failed", index_id=index_id, error=repr(error))
