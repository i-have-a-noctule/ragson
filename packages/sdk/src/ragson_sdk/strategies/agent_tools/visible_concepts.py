from collections.abc import Mapping, Sequence
from datetime import UTC, datetime

from ragson_sdk.chunks.building import concept_attributes_of
from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import LocatedConcept
from ragson_sdk.tables.extraction import is_table_of_asset


def _inside_filter(
    concepts: Sequence[LocatedConcept], concept_filter: ConceptFilter
) -> tuple[LocatedConcept, ...]:
    now = datetime.now(UTC)
    return tuple(
        located
        for located in concepts
        if concept_filter.allows(
            concept_attributes_of(located.concept), located.concept.path, now=now
        )
    )


async def visible_concepts(
    concept_lookup: ConceptLookup,
    knowledge_base_ids: Sequence[str],
    concept_filter: ConceptFilter | None,
) -> tuple[LocatedConcept, ...]:
    """The files that the filter of the question allows. Every agent tool reads only these."""
    concepts = await concept_lookup.concepts_of(knowledge_base_ids)
    if concept_filter is None:
        return concepts
    return await run_blocking(BlockingPool.FILES_AND_CPU, _inside_filter, concepts, concept_filter)


def visible_table_ids(
    table_ids: Mapping[str, tuple[str, ...]], concepts: Sequence[LocatedConcept]
) -> dict[str, tuple[str, ...]]:
    """The tables of the files in `concepts`; a knowledge base with none of them is left out."""
    visible = {
        knowledge_base_id: tuple(
            table_id
            for table_id in stored
            if any(
                located.knowledge_base_id == knowledge_base_id
                and located.concept.asset_path is not None
                and is_table_of_asset(table_id, located.concept.asset_path)
                for located in concepts
            )
        )
        for knowledge_base_id, stored in table_ids.items()
    }
    return {knowledge_base_id: kept for knowledge_base_id, kept in visible.items() if kept}
