import random
from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime
from itertools import cycle, islice

from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_server.agents.testset_generation.concept_trust import folder_of, trust_trap_pairs
from ragson_server.agents.testset_generation.profiling import linked_concept_pairs
from ragson_server.agents.testset_generation.quotas import MINIMUM_CONCEPTS_FOR_COMPARISON
from ragson_server.agents.testset_generation.schemas import ImageSource, SeedSet
from ragson_server.infrastructure.app_database.schemas import QueryType

NEAR_TOPIC_COUNT = 3
SEED_KEY_PATH_SEPARATOR = "|"
IMAGE_KEY_PAGE_SEPARATOR = "#"
SINGLE_CONCEPT_TYPES = frozenset(
    {
        QueryType.SINGLE_HOP_FACT,
        QueryType.EXACT_TERM,
        QueryType.PARAPHRASE,
        QueryType.ABSTRACT,
    }
)


def _concepts_by_folder(
    concepts: Sequence[ConceptDoc], rng: random.Random
) -> list[list[ConceptDoc]]:
    grouped: defaultdict[str, list[ConceptDoc]] = defaultdict(list)
    for concept in concepts:
        grouped[folder_of(concept.path)].append(concept)
    folders = [grouped[folder] for folder in sorted(grouped)]
    for folder_concepts in folders:
        rng.shuffle(folder_concepts)
    rng.shuffle(folders)
    return folders


def _stratified_concepts(concepts: Sequence[ConceptDoc], rng: random.Random) -> list[ConceptDoc]:
    folders = _concepts_by_folder(concepts, rng)
    deepest = max((len(folder_concepts) for folder_concepts in folders), default=0)
    return [
        folder_concepts[position]
        for position in range(deepest)
        for folder_concepts in folders
        if position < len(folder_concepts)
    ]


def _linked_pairs(bundle: KnowledgeBundle, rng: random.Random) -> list[tuple[ConceptDoc, ...]]:
    pairs: list[tuple[ConceptDoc, ...]] = list(linked_concept_pairs(bundle))
    rng.shuffle(pairs)
    return pairs


def _same_folder_pairs(
    concepts: Sequence[ConceptDoc], rng: random.Random
) -> list[tuple[ConceptDoc, ...]]:
    pairs: list[tuple[ConceptDoc, ...]] = []
    for folder_concepts in _concepts_by_folder(concepts, rng):
        if len(folder_concepts) >= MINIMUM_CONCEPTS_FOR_COMPARISON:
            pairs.extend(zip(folder_concepts[::2], folder_concepts[1::2], strict=False))
    rng.shuffle(pairs)
    return pairs


def _trust_trap_pairs(
    concepts: Sequence[ConceptDoc], rng: random.Random, now: datetime
) -> list[tuple[ConceptDoc, ...]]:
    pairs: list[tuple[ConceptDoc, ...]] = list(trust_trap_pairs(concepts, now))
    rng.shuffle(pairs)
    return pairs


def _concept_groups(
    query_type: QueryType, bundle: KnowledgeBundle, rng: random.Random, now: datetime
) -> list[tuple[ConceptDoc, ...]]:
    if query_type in SINGLE_CONCEPT_TYPES:
        return [(concept,) for concept in _stratified_concepts(bundle.concepts, rng)]
    match query_type:
        case QueryType.MULTI_HOP:
            return _linked_pairs(bundle, rng)
        case QueryType.COMPARATIVE:
            return _same_folder_pairs(bundle.concepts, rng)
        case QueryType.TRUST_TRAP:
            return _trust_trap_pairs(bundle.concepts, rng, now)
        case _:
            return []


def _touches_focus(concepts: tuple[ConceptDoc, ...], focus_paths: frozenset[str]) -> bool:
    return any(concept.path in focus_paths for concept in concepts)


def _focused_first(
    groups: list[tuple[ConceptDoc, ...]], focus_paths: frozenset[str]
) -> list[tuple[ConceptDoc, ...]]:
    focused = [group for group in groups if _touches_focus(group, focus_paths)]
    others = [group for group in groups if not _touches_focus(group, focus_paths)]
    return focused + others


def _unanswerable_seed(bundle: KnowledgeBundle, rng: random.Random) -> SeedSet:
    near_concepts = rng.sample(bundle.concepts, min(NEAR_TOPIC_COUNT, len(bundle.concepts)))
    return SeedSet(
        query_type=QueryType.UNANSWERABLE,
        near_topics=tuple(concept.title for concept in near_concepts),
    )


def seed_sets(
    query_type: QueryType,
    count: int,
    bundle: KnowledgeBundle,
    *,
    rng: random.Random,
    now: datetime,
    focus_paths: Sequence[str] = (),
) -> list[SeedSet]:
    if query_type is QueryType.UNANSWERABLE:
        return [_unanswerable_seed(bundle, rng) for _ in range(count)]
    groups = _focused_first(_concept_groups(query_type, bundle, rng, now), frozenset(focus_paths))
    if not groups:
        return []
    return [
        SeedSet(query_type=query_type, concepts=concepts)
        for concepts in islice(cycle(groups), count)
    ]


def image_key(source: ImageSource) -> str:
    """Names an image by its file and page, so no run asks about it twice."""
    image_name = f"{source.concept_path}{IMAGE_KEY_PAGE_SEPARATOR}{source.page_number}"
    return f"{QueryType.IMAGE.value}:{image_name}"


def seed_key(seed: SeedSet) -> str:
    """Names a seed by its query type and concepts, so a resumed generation skips the done ones."""
    paths = sorted(concept.path for concept in seed.concepts)
    return f"{seed.query_type.value}:{SEED_KEY_PATH_SEPARATOR.join(paths)}"
