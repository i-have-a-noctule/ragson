"""The entity graph of one index in Neo4j, Memgraph and FalkorDB, which share these queries."""

from typing import LiteralString, Protocol

from ragson_sdk.core.batching import batched
from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.graph_stores.entity_graph_rows import (
    WRITE_BATCH_SIZE,
    GraphRow,
    GraphRowParameter,
    entity_graph_of,
    entity_rows,
    fact_rows,
    mention_rows,
    passage_rows,
    similar_rows,
)

# A delete of a whole graph in one transaction can pass the memory limit of the server.
DELETE_BATCH_SIZE = 10_000

WRITE_PASSAGES_QUERY: LiteralString = """
UNWIND $rows AS row
MERGE (p:Passage {graph_id: $graph_id, chunk_id: row.chunk_id})
SET p.concept_path = row.concept_path
"""

WRITE_ENTITIES_QUERY: LiteralString = """
UNWIND $rows AS row
MERGE (:Entity {graph_id: $graph_id, name: row.name})
"""

WRITE_MENTIONS_QUERY: LiteralString = """
UNWIND $rows AS row
MATCH (p:Passage {graph_id: $graph_id, chunk_id: row.chunk_id})
MATCH (e:Entity {graph_id: $graph_id, name: row.entity})
MERGE (p)-[:MENTIONS]->(e)
"""

WRITE_FACTS_QUERY: LiteralString = """
UNWIND $rows AS row
MATCH (s:Entity {graph_id: $graph_id, name: row.subject})
MATCH (o:Entity {graph_id: $graph_id, name: row.object})
MERGE (s)-[f:FACT {fact_id: row.fact_id}]->(o)
SET f.predicate = row.predicate, f.occurrences = row.occurrences
"""

WRITE_SIMILAR_QUERY: LiteralString = """
UNWIND $rows AS row
MATCH (a:Entity {graph_id: $graph_id, name: row.first})
MATCH (b:Entity {graph_id: $graph_id, name: row.second})
MERGE (a)-[s:SIMILAR]->(b)
SET s.score = row.score
"""

READ_PASSAGES_QUERY: LiteralString = """
MATCH (p:Passage {graph_id: $graph_id})
RETURN p.chunk_id AS chunk_id, p.concept_path AS concept_path
ORDER BY chunk_id SKIP $skip LIMIT $limit
"""

READ_MENTIONS_QUERY: LiteralString = """
MATCH (p:Passage {graph_id: $graph_id})-[:MENTIONS]->(e:Entity)
RETURN p.chunk_id AS chunk_id, e.name AS entity
ORDER BY chunk_id, entity SKIP $skip LIMIT $limit
"""

READ_FACTS_QUERY: LiteralString = """
MATCH (s:Entity {graph_id: $graph_id})-[f:FACT]->(o:Entity)
RETURN f.fact_id AS fact_id, s.name AS subject, f.predicate AS predicate, o.name AS object,
       f.occurrences AS occurrences
ORDER BY fact_id SKIP $skip LIMIT $limit
"""

READ_SIMILAR_QUERY: LiteralString = """
MATCH (a:Entity {graph_id: $graph_id})-[s:SIMILAR]->(b:Entity)
RETURN a.name AS first, b.name AS second, s.score AS score
ORDER BY first, second SKIP $skip LIMIT $limit
"""

DELETE_ENTITIES_QUERY: LiteralString = """
MATCH (e:Entity {graph_id: $graph_id})
WITH e LIMIT $limit
DETACH DELETE e
"""

DELETE_PASSAGES_QUERY: LiteralString = """
MATCH (p:Passage {graph_id: $graph_id})
WITH p LIMIT $limit
DETACH DELETE p
"""

COUNT_ENTITIES_QUERY: LiteralString = """
MATCH (e:Entity {graph_id: $graph_id}) RETURN count(e) AS nodes
"""

COUNT_PASSAGES_QUERY: LiteralString = """
MATCH (p:Passage {graph_id: $graph_id}) RETURN count(p) AS nodes
"""


DELETE_QUERIES: tuple[tuple[LiteralString, LiteralString], ...] = (
    (COUNT_ENTITIES_QUERY, DELETE_ENTITIES_QUERY),
    (COUNT_PASSAGES_QUERY, DELETE_PASSAGES_QUERY),
)


class CypherRunner(Protocol):
    async def __call__(self, query: LiteralString, **parameters: object) -> list[GraphRow]:
        """The rows of one query, each with its values in the order of the RETURN."""
        ...


async def write_entity_graph(run: CypherRunner, *, graph_id: str, graph: EntityGraph) -> None:
    writes: tuple[tuple[LiteralString, list[GraphRowParameter]], ...] = (
        (WRITE_PASSAGES_QUERY, passage_rows(graph)),
        (WRITE_ENTITIES_QUERY, entity_rows(graph)),
        (WRITE_MENTIONS_QUERY, mention_rows(graph)),
        (WRITE_FACTS_QUERY, fact_rows(graph)),
        (WRITE_SIMILAR_QUERY, similar_rows(graph)),
    )
    for query, rows in writes:
        for batch in batched(rows, WRITE_BATCH_SIZE):
            await run(query, graph_id=graph_id, rows=list(batch))


async def read_entity_graph(run: CypherRunner, *, graph_id: str, page_size: int) -> EntityGraph:
    return entity_graph_of(
        passages=await _all_pages(run, READ_PASSAGES_QUERY, graph_id, page_size),
        mentions=await _all_pages(run, READ_MENTIONS_QUERY, graph_id, page_size),
        facts=await _all_pages(run, READ_FACTS_QUERY, graph_id, page_size),
        similar=await _all_pages(run, READ_SIMILAR_QUERY, graph_id, page_size),
    )


async def delete_entity_graph(run: CypherRunner, *, graph_id: str) -> None:
    for count_query, delete_query in DELETE_QUERIES:
        ((node_count,),) = await run(count_query, graph_id=graph_id)
        for _ in range(0, node_count, DELETE_BATCH_SIZE):
            await run(delete_query, graph_id=graph_id, limit=DELETE_BATCH_SIZE)


async def _all_pages(
    run: CypherRunner, query: LiteralString, graph_id: str, page_size: int
) -> list[GraphRow]:
    rows: list[GraphRow] = []
    while True:
        page = await run(query, graph_id=graph_id, skip=len(rows), limit=page_size)
        rows.extend(page)
        if len(page) < page_size:
            return rows
