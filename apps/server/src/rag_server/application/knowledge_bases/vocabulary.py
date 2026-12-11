from collections.abc import Iterable, Sequence
from pathlib import Path

from rag_sdk.chunks.schemas import KnowledgeBaseVocabulary, root_folder_of
from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.knowledge.schemas import KnowledgeBaseSource


def knowledge_base_vocabulary(
    loader: KnowledgeBaseLoader,
    knowledge_bases_directory: Path,
    knowledge_base_ids: Sequence[str],
) -> KnowledgeBaseVocabulary:
    """The types, tags, statuses, trust tiers and root folders the concepts really hold."""
    concepts = [
        concept
        for knowledge_base_id in knowledge_base_ids
        if (knowledge_bases_directory / knowledge_base_id).is_dir()
        for concept in loader.load(
            KnowledgeBaseSource(
                knowledge_base_id=knowledge_base_id,
                root=knowledge_bases_directory / knowledge_base_id,
            )
        ).concepts
    ]
    return KnowledgeBaseVocabulary(
        concept_types=_sorted_values(concept.concept_type for concept in concepts),
        tags=_sorted_values(tag for concept in concepts for tag in concept.tags),
        statuses=_sorted_values(concept.status for concept in concepts),
        trust_tiers=tuple(sorted({concept.trust_tier for concept in concepts})),
        root_folders=_sorted_values(root_folder_of(concept.path) for concept in concepts),
    )


def _sorted_values(values: Iterable[str]) -> tuple[str, ...]:
    return tuple(sorted({value for value in values if value}))
