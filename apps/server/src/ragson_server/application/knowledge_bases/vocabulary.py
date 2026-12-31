from collections.abc import Iterable, Sequence
from pathlib import Path

from ragson_sdk.chunks.schemas import KnowledgeBaseVocabulary, root_folder_of
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.concept_lookup import newest_change
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBaseSource

EMPTY_VOCABULARY = KnowledgeBaseVocabulary()


class KnowledgeBaseVocabularies:
    """The metadata values of each knowledge base, read again only when one of its files changes."""

    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._vocabulary_by_knowledge_base: dict[str, tuple[float, KnowledgeBaseVocabulary]] = {}

    async def vocabulary(self, knowledge_base_ids: Sequence[str]) -> KnowledgeBaseVocabulary:
        """The types, tags, statuses, trust tiers and root folders the concepts really hold."""
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, self._vocabulary_from_files, tuple(knowledge_base_ids)
        )

    def _vocabulary_from_files(self, knowledge_base_ids: Sequence[str]) -> KnowledgeBaseVocabulary:
        vocabularies = [
            self._vocabulary_of(knowledge_base_id) for knowledge_base_id in knowledge_base_ids
        ]
        return KnowledgeBaseVocabulary(
            concept_types=_sorted_values(
                concept_type
                for vocabulary in vocabularies
                for concept_type in vocabulary.concept_types
            ),
            tags=_sorted_values(tag for vocabulary in vocabularies for tag in vocabulary.tags),
            statuses=_sorted_values(
                status for vocabulary in vocabularies for status in vocabulary.statuses
            ),
            trust_tiers=tuple(
                sorted({tier for vocabulary in vocabularies for tier in vocabulary.trust_tiers})
            ),
            root_folders=_sorted_values(
                folder for vocabulary in vocabularies for folder in vocabulary.root_folders
            ),
        )

    def _vocabulary_of(self, knowledge_base_id: str) -> KnowledgeBaseVocabulary:
        knowledge_base_root = self._knowledge_bases_directory / knowledge_base_id
        if not knowledge_base_root.is_dir():
            return EMPTY_VOCABULARY
        signature = newest_change(knowledge_base_root)
        cached = self._vocabulary_by_knowledge_base.get(knowledge_base_id)
        if cached is not None and cached[0] == signature:
            return cached[1]
        bundle = self._loader.load(
            KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=knowledge_base_root)
        )
        vocabulary = _vocabulary_in(bundle.concepts)
        self._vocabulary_by_knowledge_base[knowledge_base_id] = (signature, vocabulary)
        return vocabulary


def _vocabulary_in(concepts: Sequence[ConceptDoc]) -> KnowledgeBaseVocabulary:
    return KnowledgeBaseVocabulary(
        concept_types=_sorted_values(concept.concept_type for concept in concepts),
        tags=_sorted_values(tag for concept in concepts for tag in concept.tags),
        statuses=_sorted_values(concept.status for concept in concepts),
        trust_tiers=tuple(sorted({concept.trust_tier for concept in concepts})),
        root_folders=_sorted_values(root_folder_of(concept.path) for concept in concepts),
    )


def _sorted_values(values: Iterable[str]) -> tuple[str, ...]:
    return tuple(sorted({value for value in values if value}))
