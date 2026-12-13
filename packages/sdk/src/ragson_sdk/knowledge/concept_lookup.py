from collections.abc import Sequence
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBaseSource, LocatedConcept


class ConceptLookup:
    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._concepts_by_knowledge_base: dict[str, dict[str, ConceptDoc]] = {}

    async def find(
        self, knowledge_base_ids: Sequence[str], concept_path: str
    ) -> LocatedConcept | None:
        for knowledge_base_id in knowledge_base_ids:
            concept = (await self._concepts(knowledge_base_id)).get(concept_path)
            if concept is not None:
                return LocatedConcept(knowledge_base_id=knowledge_base_id, concept=concept)
        return None

    async def _concepts(self, knowledge_base_id: str) -> dict[str, ConceptDoc]:
        cached_concepts = self._concepts_by_knowledge_base.get(knowledge_base_id)
        if cached_concepts is not None:
            return cached_concepts
        knowledge_base_root = self._knowledge_bases_directory / knowledge_base_id
        if not knowledge_base_root.is_dir():
            return {}
        with measure_latency("document_fetch"):
            bundle = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                self._loader.load,
                KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=knowledge_base_root),
            )
        concepts = {concept.path: concept for concept in bundle.concepts}
        self._concepts_by_knowledge_base[knowledge_base_id] = concepts
        return concepts
