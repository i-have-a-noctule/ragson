from collections import Counter, defaultdict
from datetime import datetime

from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_server.agents.testset_generation.concept_trust import folder_of, trust_trap_pairs
from ragson_server.agents.testset_generation.schemas import FolderProfile, KnowledgeBaseProfile

TOP_TAG_COUNT = 15
SAMPLE_TITLES_PER_FOLDER = 5


def _folder_profiles(concepts: tuple[ConceptDoc, ...]) -> tuple[FolderProfile, ...]:
    concepts_by_folder: defaultdict[str, list[ConceptDoc]] = defaultdict(list)
    for concept in concepts:
        concepts_by_folder[folder_of(concept.path)].append(concept)
    return tuple(
        FolderProfile(
            path=folder,
            concept_count=len(folder_concepts),
            sample_titles=tuple(
                concept.title for concept in folder_concepts[:SAMPLE_TITLES_PER_FOLDER]
            ),
        )
        for folder, folder_concepts in sorted(concepts_by_folder.items())
    )


def linked_concept_pairs(bundle: KnowledgeBundle) -> list[tuple[ConceptDoc, ConceptDoc]]:
    concepts_by_path = {concept.path: concept for concept in bundle.concepts}
    return [
        (concepts_by_path[link.source], concepts_by_path[link.target])
        for link in bundle.links
        if link.source in concepts_by_path
        and link.target in concepts_by_path
        and link.source != link.target
    ]


def knowledge_base_profile(
    bundle: KnowledgeBundle, *, now: datetime, image_count: int
) -> KnowledgeBaseProfile:
    concepts = bundle.concepts
    folders = _folder_profiles(concepts)
    tag_counts = Counter(tag for concept in concepts for tag in concept.tags)
    trap_candidates = {candidate.path for candidate, _ in trust_trap_pairs(concepts, now)}
    return KnowledgeBaseProfile(
        knowledge_base_id=bundle.knowledge_base_id,
        concept_count=len(concepts),
        folders=folders,
        concept_types=dict(Counter(concept.concept_type for concept in concepts)),
        statuses=dict(Counter(concept.status for concept in concepts)),
        trust_tiers=dict(Counter(concept.trust_tier for concept in concepts)),
        stale_concepts=sum(concept.is_stale(now) for concept in concepts),
        link_count=len(linked_concept_pairs(bundle)),
        trust_trap_candidates=len(trap_candidates),
        largest_folder_size=max((folder.concept_count for folder in folders), default=0),
        image_count=image_count,
        top_tags=tuple(tag for tag, _ in tag_counts.most_common(TOP_TAG_COUNT)),
    )
