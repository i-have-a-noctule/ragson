from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass

from ragson_sdk.entity_graphs.pagerank import WeightedNeighbors
from ragson_sdk.entity_graphs.schemas import EntityGraph, GraphFact, GraphPassage
from ragson_sdk.knowledge.schemas import ConceptLink

MENTION_WEIGHT = 1.0
# Below a mention, so a link between two documents adds evidence and never outranks a fact.
DOCUMENT_LINK_WEIGHT = 0.5


@dataclass(frozen=True, slots=True)
class SearchableGraph:
    """An entity graph ready to rank: the passages come first, then the entities, then one node
    for each linked document."""

    passages: tuple[GraphPassage, ...]
    neighbors: WeightedNeighbors
    node_by_chunk_id: dict[str, int]
    node_by_entity: dict[str, int]
    passage_count_by_entity: dict[str, int]
    fact_by_id: dict[str, GraphFact]
    entities: int
    edges: int


def searchable_graph(
    graph: EntityGraph, document_links: Sequence[ConceptLink] = ()
) -> SearchableGraph:
    entities = graph.entities
    node_by_chunk_id = {
        passage.chunk_id: position for position, passage in enumerate(graph.passages)
    }
    first_entity = len(graph.passages)
    node_by_entity = {name: first_entity + position for position, name in enumerate(entities)}
    first_document = first_entity + len(entities)
    linked_paths = dict.fromkeys(
        path for link in document_links for path in (link.source, link.target)
    )
    node_by_document = {path: first_document + place for place, path in enumerate(linked_paths)}

    weight_by_edge: defaultdict[tuple[int, int], float] = defaultdict(float)
    passage_count_by_entity: defaultdict[str, int] = defaultdict(int)
    for position, passage in enumerate(graph.passages):
        for entity in passage.entities:
            passage_count_by_entity[entity] += 1
            weight_by_edge[position, node_by_entity[entity]] += MENTION_WEIGHT
        document = node_by_document.get(passage.concept_path)
        if document is not None:
            weight_by_edge[position, document] += DOCUMENT_LINK_WEIGHT
    for fact in graph.facts:
        weight_by_edge[_edge(node_by_entity[fact.subject], node_by_entity[fact.object])] += (
            fact.occurrences
        )
    for pair in graph.similar:
        weight_by_edge[_edge(node_by_entity[pair.first], node_by_entity[pair.second])] += pair.score
    for link in document_links:
        edge = _edge(node_by_document[link.source], node_by_document[link.target])
        weight_by_edge[edge] += DOCUMENT_LINK_WEIGHT

    neighbors: list[list[tuple[int, float]]] = [
        [] for _ in range(first_document + len(node_by_document))
    ]
    for (first, second), weight in weight_by_edge.items():
        # A fact about itself says nothing about another node.
        if first != second:
            neighbors[first].append((second, weight))
            neighbors[second].append((first, weight))
    return SearchableGraph(
        passages=graph.passages,
        neighbors=neighbors,
        node_by_chunk_id=node_by_chunk_id,
        node_by_entity=node_by_entity,
        passage_count_by_entity=dict(passage_count_by_entity),
        fact_by_id={fact.fact_id: fact for fact in graph.facts},
        entities=len(entities),
        edges=len(weight_by_edge),
    )


def _edge(first: int, second: int) -> tuple[int, int]:
    """One key for both directions, so every weight between two nodes adds up."""
    return (first, second) if first <= second else (second, first)
