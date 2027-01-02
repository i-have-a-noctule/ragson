from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from time import monotonic

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.lazy_loading import register_releasable
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.file_walk import files_under
from ragson_sdk.knowledge.schemas import (
    ConceptDoc,
    KnowledgeBaseSource,
    LocatedConcept,
)

NO_FILES_SIGNATURE = 0.0


def newest_change(root: Path) -> float:
    """The newest modification time of any file under the root: the cache key of a bundle."""
    return max(
        (entry.stat().st_mtime for entry in files_under(root, include_hidden=True)),
        default=NO_FILES_SIGNATURE,
    )


@dataclass(slots=True)
class _CachedConcepts:
    signature: float
    concepts: dict[str, ConceptDoc]
    last_used_at: float


class ConceptLookup:
    """The concepts of each knowledge base, loaded again when a file changes or after idle time."""

    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._cached_by_knowledge_base: dict[str, _CachedConcepts] = {}
        register_releasable(self)

    def release_if_idle(self, idle_seconds: float) -> bool:
        # Runs on another thread than the questions, so it reads a copy of the cache.
        idle_knowledge_base_ids = [
            knowledge_base_id
            for knowledge_base_id, cached in tuple(self._cached_by_knowledge_base.items())
            if monotonic() - cached.last_used_at >= idle_seconds
        ]
        for knowledge_base_id in idle_knowledge_base_ids:
            self._cached_by_knowledge_base.pop(knowledge_base_id, None)
        return bool(idle_knowledge_base_ids)

    async def concepts_of(self, knowledge_base_ids: Sequence[str]) -> tuple[LocatedConcept, ...]:
        """Every concept, in path order inside each knowledge base."""
        return tuple(
            [
                LocatedConcept(knowledge_base_id=knowledge_base_id, concept=concept)
                for knowledge_base_id in knowledge_base_ids
                for _, concept in sorted((await self._concepts(knowledge_base_id)).items())
            ]
        )

    async def _concepts(self, knowledge_base_id: str) -> dict[str, ConceptDoc]:
        knowledge_base_root = self._knowledge_bases_directory / knowledge_base_id
        if not knowledge_base_root.is_dir():
            return {}
        signature = await run_blocking(
            BlockingPool.FILES_AND_CPU, newest_change, knowledge_base_root
        )
        cached = self._cached_by_knowledge_base.get(knowledge_base_id)
        if cached is not None and cached.signature == signature:
            cached.last_used_at = monotonic()
            return cached.concepts
        with measure_latency("document_fetch"):
            bundle = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                self._loader.load,
                KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=knowledge_base_root),
            )
        concepts = {concept.path: concept for concept in bundle.concepts}
        self._cached_by_knowledge_base[knowledge_base_id] = _CachedConcepts(
            signature=signature, concepts=concepts, last_used_at=monotonic()
        )
        return concepts
