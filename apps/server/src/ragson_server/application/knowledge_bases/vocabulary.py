from collections.abc import Iterable, Sequence
from pathlib import Path

from ragson_sdk.chunks.schemas import KnowledgeBaseVocabulary, root_folder_of
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBaseSource

NO_FILES_SIGNATURE = 0.0


class KnowledgeBaseVocabularies:
    """The metadata values of each knowledge base, read again only when one of its files changes."""

    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._concepts_by_knowledge_base: dict[str, tuple[float, tuple[ConceptDoc, ...]]] = {}

    async def vocabulary(self, knowledge_base_ids: Sequence[str]) -> KnowledgeBaseVocabulary:
        """The types, tags, statuses, trust tiers and root folders the concepts really hold."""
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, self._vocabulary_from_files, tuple(knowledge_base_ids)
        )

    def _vocabulary_from_files(self, knowledge_base_ids: Sequence[str]) -> KnowledgeBaseVocabulary:
        concepts = [
            concept
            for knowledge_base_id in knowledge_base_ids
            for concept in self._concepts(knowledge_base_id)
        ]
        return KnowledgeBaseVocabulary(
            concept_types=_sorted_values(concept.concept_type for concept in concepts),
            tags=_sorted_values(tag for concept in concepts for tag in concept.tags),
            statuses=_sorted_values(concept.status for concept in concepts),
            trust_tiers=tuple(sorted({concept.trust_tier for concept in concepts})),
            root_folders=_sorted_values(root_folder_of(concept.path) for concept in concepts),
        )

    def _concepts(self, knowledge_base_id: str) -> tuple[ConceptDoc, ...]:
        knowledge_base_root = self._knowledge_bases_directory / knowledge_base_id
        if not knowledge_base_root.is_dir():
            return ()
        signature = _newest_change(knowledge_base_root)
        cached = self._concepts_by_knowledge_base.get(knowledge_base_id)
        if cached is not None and cached[0] == signature:
            return cached[1]
        concepts = self._loader.load(
            KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=knowledge_base_root)
        ).concepts
        self._concepts_by_knowledge_base[knowledge_base_id] = (signature, concepts)
        return concepts


def _newest_change(root: Path) -> float:
    return max(
        (path.stat().st_mtime for path in root.rglob("*") if path.is_file()),
        default=NO_FILES_SIGNATURE,
    )


def _sorted_values(values: Iterable[str]) -> tuple[str, ...]:
    return tuple(sorted({value for value in values if value}))
