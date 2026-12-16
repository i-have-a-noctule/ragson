from collections.abc import Iterable
from datetime import UTC, datetime

from ragson_sdk.chunks.building import concept_attributes_of
from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.knowledge.schemas import ConceptDoc


def concept_in_scope(concept: ConceptDoc, concept_filter: ConceptFilter | None) -> bool:
    """The rule of the search filters, so every read tool keeps the scope of the run."""
    if concept_filter is None:
        return True
    return concept_filter.allows(
        concept_attributes_of(concept), concept.path, now=datetime.now(UTC)
    )


def any_concept_in_scope(
    concepts: Iterable[ConceptDoc], concept_filter: ConceptFilter | None
) -> bool:
    return any(concept_in_scope(concept, concept_filter) for concept in concepts)


def outside_scope(target: str) -> str:
    """A tool reply, never an error: the agent reads it and searches inside the scope instead."""
    return (
        f"{target} is outside the scope of this run, so it can not be read. "
        "Search for passages inside the scope instead."
    )
