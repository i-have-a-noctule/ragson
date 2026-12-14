from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime
from itertools import islice

from ragson_sdk.knowledge.schemas import ConceptDoc

DEPRECATED_STATUS = "deprecated"
UNVERIFIED_TRUST_TIER = "unverified"
ROOT_FOLDER = ""
PATH_SEPARATOR = "/"
FOLDER_KEY_PREFIX = "folder:"
TAG_KEY_PREFIX = "tag:"
MAXIMUM_COUNTERPARTS_PER_TRAP = 3
SIBLING_SCAN_LIMIT = 50


def folder_of(concept_path: str) -> str:
    folder, separator, _ = concept_path.partition(PATH_SEPARATOR)
    return folder if separator else ROOT_FOLDER


def is_outdated(concept: ConceptDoc, now: datetime) -> bool:
    return concept.status == DEPRECATED_STATUS or concept.is_stale(now)


def has_reviewed_concepts(concepts: Sequence[ConceptDoc]) -> bool:
    return any(concept.trust_tier != UNVERIFIED_TRUST_TIER for concept in concepts)


# Concepts default to "unverified", so that tier only marks a trap when reviewed concepts exist.
def is_trap_candidate(concept: ConceptDoc, now: datetime, *, reviewed_concepts_exist: bool) -> bool:
    is_unverified_among_reviewed = (
        reviewed_concepts_exist and concept.trust_tier == UNVERIFIED_TRUST_TIER
    )
    return is_outdated(concept, now) or is_unverified_among_reviewed


def is_current(concept: ConceptDoc, now: datetime, *, reviewed_concepts_exist: bool) -> bool:
    return not is_trap_candidate(concept, now, reviewed_concepts_exist=reviewed_concepts_exist)


def _sibling_keys(concept: ConceptDoc) -> tuple[str, ...]:
    return (
        f"{FOLDER_KEY_PREFIX}{folder_of(concept.path)}",
        *(f"{TAG_KEY_PREFIX}{tag}" for tag in concept.tags),
    )


def _current_by_sibling_key(current: Sequence[ConceptDoc]) -> dict[str, list[ConceptDoc]]:
    concepts_by_key: defaultdict[str, list[ConceptDoc]] = defaultdict(list)
    for concept in current:
        for key in _sibling_keys(concept):
            concepts_by_key[key].append(concept)
    return concepts_by_key


def _counterparts(
    candidate: ConceptDoc, current_by_key: dict[str, list[ConceptDoc]]
) -> list[ConceptDoc]:
    siblings = (
        sibling for key in _sibling_keys(candidate) for sibling in current_by_key.get(key, ())
    )
    unique_siblings = {sibling.path: sibling for sibling in islice(siblings, SIBLING_SCAN_LIMIT)}
    return list(unique_siblings.values())[:MAXIMUM_COUNTERPARTS_PER_TRAP]


def trust_trap_pairs(
    concepts: Sequence[ConceptDoc], now: datetime
) -> list[tuple[ConceptDoc, ConceptDoc]]:
    reviewed_concepts_exist = has_reviewed_concepts(concepts)
    current = [
        concept
        for concept in concepts
        if is_current(concept, now, reviewed_concepts_exist=reviewed_concepts_exist)
    ]
    current_by_key = _current_by_sibling_key(current)
    return [
        (candidate, counterpart)
        for candidate in concepts
        if is_trap_candidate(candidate, now, reviewed_concepts_exist=reviewed_concepts_exist)
        for counterpart in _counterparts(candidate, current_by_key)
    ]


def current_concept_paths(concepts: Sequence[ConceptDoc], now: datetime) -> frozenset[str]:
    reviewed_concepts_exist = has_reviewed_concepts(concepts)
    return frozenset(
        concept.path
        for concept in concepts
        if is_current(concept, now, reviewed_concepts_exist=reviewed_concepts_exist)
    )
