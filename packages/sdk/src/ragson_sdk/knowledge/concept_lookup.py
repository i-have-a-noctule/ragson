from collections.abc import Sequence
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import (
    ConceptDoc,
    KnowledgeBaseSource,
    LocatedConcept,
)

NO_FILES_SIGNATURE = 0.0


def newest_change(root: Path) -> float:
    """The newest modification time of any file under the root: the cache key of a bundle."""
    return max(
        (path.stat().st_mtime for path in root.rglob("*") if path.is_file()),
        default=NO_FILES_SIGNATURE,
    )


class ConceptLookup:
    """The concepts of each knowledge base, loaded again only when one of its files changes."""

    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._concepts_by_knowledge_base: dict[str, tuple[float, dict[str, ConceptDoc]]] = {}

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
        cached = self._concepts_by_knowledge_base.get(knowledge_base_id)
        if cached is not None and cached[0] == signature:
            return cached[1]
        with measure_latency("document_fetch"):
            bundle = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                self._loader.load,
                KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=knowledge_base_root),
            )
        concepts = {concept.path: concept for concept in bundle.concepts}
        self._concepts_by_knowledge_base[knowledge_base_id] = (signature, concepts)
        return concepts
