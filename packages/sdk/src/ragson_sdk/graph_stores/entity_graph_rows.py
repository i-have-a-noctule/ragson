from collections import defaultdict
from collections.abc import Sequence
from typing import Any

from ragson_sdk.entity_graphs.schemas import (
    EntityGraph,
    GraphFact,
    GraphPassage,
    SimilarEntities,
)

# A row as a driver returns it: untyped until the graph models validate it.
GraphRow = Sequence[Any]
GraphRowParameter = dict[str, str | int | float]

WRITE_BATCH_SIZE = 1_000


def passage_rows(graph: EntityGraph) -> list[GraphRowParameter]:
    return [
        {"chunk_id": passage.chunk_id, "concept_path": passage.concept_path}
        for passage in graph.passages
    ]


def entity_rows(graph: EntityGraph) -> list[GraphRowParameter]:
    return [{"name": entity} for entity in graph.entities]


def mention_rows(graph: EntityGraph) -> list[GraphRowParameter]:
    return [
        {"chunk_id": passage.chunk_id, "entity": entity}
        for passage in graph.passages
        for entity in passage.entities
    ]


def fact_rows(graph: EntityGraph) -> list[GraphRowParameter]:
    return [
        {
            "fact_id": fact.fact_id,
            "subject": fact.subject,
            "predicate": fact.predicate,
            "object": fact.object,
            "occurrences": fact.occurrences,
        }
        for fact in graph.facts
    ]


def similar_rows(graph: EntityGraph) -> list[GraphRowParameter]:
    return [
        {"first": pair.first, "second": pair.second, "score": pair.score} for pair in graph.similar
    ]


def entity_graph_of(
    *,
    passages: Sequence[GraphRow],
    mentions: Sequence[GraphRow],
    facts: Sequence[GraphRow],
    similar: Sequence[GraphRow],
) -> EntityGraph:
    entities_by_chunk: defaultdict[str, list[str]] = defaultdict(list)
    for chunk_id, entity in mentions:
        entities_by_chunk[chunk_id].append(entity)
    return EntityGraph(
        passages=tuple(
            GraphPassage(
                chunk_id=chunk_id,
                concept_path=concept_path,
                entities=tuple(entities_by_chunk[chunk_id]),
            )
            for chunk_id, concept_path in passages
        ),
        facts=tuple(
            GraphFact(
                fact_id=fact_id,
                subject=subject,
                predicate=predicate,
                object=object_name,
                occurrences=occurrences,
            )
            for fact_id, subject, predicate, object_name, occurrences in facts
        ),
        similar=tuple(
            SimilarEntities(first=first, second=second, score=score)
            for first, second, score in similar
        ),
    )
