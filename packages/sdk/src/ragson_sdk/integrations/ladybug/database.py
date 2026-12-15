from collections.abc import Generator, Sequence
from contextlib import contextmanager, suppress
from pathlib import Path

from ladybug import Connection, QueryResult
from pydantic import TypeAdapter

from ragson_sdk.core.batching import batched
from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.graph_stores.cypher import concept_rows
from ragson_sdk.graph_stores.entity_graph_rows import (
    WRITE_BATCH_SIZE,
    GraphRowParameter,
    entity_graph_of,
    entity_rows,
    fact_rows,
    mention_rows,
    passage_rows,
    similar_rows,
)
from ragson_sdk.graph_stores.schemas import (
    EntityGraphWriteRequest,
    GraphConceptHashes,
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphNode,
    GraphPruneRequest,
)
from ragson_sdk.integrations.ladybug import entity_graph_queries as entity_queries
from ragson_sdk.integrations.ladybug.shared_database import (
    SharedDatabase,
    acquire_database,
    release_database,
)
from ragson_sdk.knowledge.schemas import ConceptDoc, ConceptLink

DATABASE_FILE_NAME = "graph.ladybug"
NODE_ID_SEPARATOR = "\n"

CREATE_CONCEPT_TABLE = """
CREATE NODE TABLE IF NOT EXISTS Concept(
    id STRING PRIMARY KEY,
    knowledge_base_id STRING,
    path STRING,
    title STRING,
    type STRING,
    status STRING,
    trust_tier STRING,
    stale_after STRING,
    content_hash STRING
)
"""
CREATE_LINK_TABLE = "CREATE REL TABLE IF NOT EXISTS LINKS(FROM Concept TO Concept)"

REACHABILITY_QUERY = "RETURN 1"

UPSERT_CONCEPTS_QUERY = """
UNWIND $concepts AS row
MERGE (c:Concept {id: row.id})
SET c.knowledge_base_id = $knowledge_base_id,
    c.path = row.path,
    c.title = row.title,
    c.type = row.concept_type,
    c.status = row.status,
    c.trust_tier = row.trust_tier,
    c.stale_after = row.stale_after,
    c.content_hash = row.content_hash
"""

UPSERT_LINKS_QUERY = """
UNWIND $links AS link
MERGE (source:Concept {id: link.source_id})
ON CREATE SET source.knowledge_base_id = $knowledge_base_id, source.path = link.source
MERGE (target:Concept {id: link.target_id})
ON CREATE SET target.knowledge_base_id = $knowledge_base_id, target.path = link.target
MERGE (source)-[:LINKS]->(target)
"""

COUNT_LINKS_QUERY = """
MATCH (:Concept {knowledge_base_id: $knowledge_base_id})-[link:LINKS]->(:Concept)
RETURN count(link)
"""

DELETE_MISSING_QUERY = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
WHERE NOT c.path IN $keep_paths
DETACH DELETE c
RETURN count(c)
"""

NEIGHBORS_QUERY = """
UNWIND $frontier_ids AS frontier_id
MATCH (c:Concept {id: frontier_id})-[:LINKS]-(n:Concept)
WHERE NOT n.id IN $visited_ids
RETURN DISTINCT n.path, n.title, n.type
"""

EDGES_QUERY = """
UNWIND $node_ids AS node_id
MATCH (a:Concept {id: node_id})-[:LINKS]->(b:Concept)
WHERE b.id IN $node_ids
RETURN a.path, b.path
"""

CONCEPT_HASHES_QUERY = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
RETURN c.path, c.content_hash
"""

DELETE_KNOWLEDGE_BASE_QUERY = """
MATCH (c:Concept {knowledge_base_id: $knowledge_base_id})
DETACH DELETE c
"""

LIST_KNOWLEDGE_BASE_IDS_QUERY = "MATCH (c:Concept) RETURN DISTINCT c.knowledge_base_id"

Row = list[str | int | float | None]
rows_adapter = TypeAdapter(list[Row])


def _node_id(scope: str, name: str) -> str:
    """A primary key has one column here, so it joins the two that identify a node."""
    return f"{scope}{NODE_ID_SEPARATOR}{name}"


def _concept_rows(knowledge_base_id: str, concepts: Sequence[ConceptDoc]) -> list[dict[str, str]]:
    """Every row of a list parameter needs the same type per column, so no value is missing."""
    return [
        {
            "id": _node_id(knowledge_base_id, concept.path),
            **{column: value or "" for column, value in row.items()},
        }
        for concept, row in zip(concepts, concept_rows(concepts), strict=True)
    ]


def _keyed(
    graph_id: str, rows: Sequence[GraphRowParameter], **columns_by_key: str
) -> list[GraphRowParameter]:
    """Adds the primary key of each node that a row names."""
    return [
        {
            **row,
            **{key: _node_id(graph_id, str(row[column])) for key, column in columns_by_key.items()},
        }
        for row in rows
    ]


def _rows(connection: Connection, query: str, parameters: dict[str, object]) -> list[Row]:
    result = connection.execute(query, parameters)
    assert isinstance(result, QueryResult)
    with result:
        return rows_adapter.validate_python(result.get_all())


class LadybugDatabase:
    """All queries of the Ladybug store. It blocks, so the store runs each call in a pool thread."""

    _shared: SharedDatabase

    def __init__(self, *, directory: Path) -> None:
        self._database_path = directory / DATABASE_FILE_NAME
        self._is_open = False

    def open(self) -> None:
        self._shared = acquire_database(self._database_path)
        self._is_open = True
        with self._transaction() as connection:
            connection.execute(CREATE_CONCEPT_TABLE)
            connection.execute(CREATE_LINK_TABLE)
            for create_table in entity_queries.CREATE_ENTITY_GRAPH_TABLES:
                connection.execute(create_table)

    def ping(self) -> bool:
        return bool(self._read(REACHABILITY_QUERY))

    def close(self) -> None:
        if self._is_open:
            self._is_open = False
            release_database(self._database_path)

    def upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        self._write(
            UPSERT_CONCEPTS_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            concepts=_concept_rows(request.knowledge_base_id, request.concepts),
        )

    def upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        knowledge_base: dict[str, object] = {"knowledge_base_id": request.knowledge_base_id}
        link_rows = [
            {
                "source": link.source,
                "source_id": _node_id(request.knowledge_base_id, link.source),
                "target": link.target,
                "target_id": _node_id(request.knowledge_base_id, link.target),
            }
            for link in request.links
        ]
        # The engine reports no count of created links. One transaction under the write lock
        # keeps every other writer out between the two counts.
        with self._transaction() as connection:
            ((links_before,),) = _rows(connection, COUNT_LINKS_QUERY, knowledge_base)
            connection.execute(UPSERT_LINKS_QUERY, {**knowledge_base, "links": link_rows})
            ((links_after,),) = _rows(connection, COUNT_LINKS_QUERY, knowledge_base)
        return int(links_after or 0) - int(links_before or 0)

    def prune_concepts(self, request: GraphPruneRequest) -> int:
        ((deleted,),) = self._write(
            DELETE_MISSING_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            keep_paths=list(request.keep_paths),
        )
        return int(deleted or 0)

    def concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        rows = self._read(CONCEPT_HASHES_QUERY, knowledge_base_id=request.knowledge_base_id)
        return GraphConceptHashes(
            # A concept that only a link created has no hash yet. The empty text differs from
            # every real hash, so the next ingestion fills the concept.
            content_hashes_by_path={
                str(path): str(content_hash or "") for path, content_hash in rows
            }
        )

    def delete_knowledge_base(self, knowledge_base_id: str) -> None:
        self._write(DELETE_KNOWLEDGE_BASE_QUERY, knowledge_base_id=knowledge_base_id)

    def write_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        graph_id, graph = request.graph_id, request.graph
        writes = (
            (
                entity_queries.WRITE_PASSAGES_QUERY,
                _keyed(graph_id, passage_rows(graph), id="chunk_id"),
            ),
            (entity_queries.WRITE_ENTITIES_QUERY, _keyed(graph_id, entity_rows(graph), id="name")),
            (
                entity_queries.WRITE_MENTIONS_QUERY,
                _keyed(graph_id, mention_rows(graph), chunk_key="chunk_id", entity_key="entity"),
            ),
            (
                entity_queries.WRITE_FACTS_QUERY,
                _keyed(graph_id, fact_rows(graph), subject_key="subject", object_key="object"),
            ),
            (
                entity_queries.WRITE_SIMILAR_QUERY,
                _keyed(graph_id, similar_rows(graph), first_key="first", second_key="second"),
            ),
        )
        with self._transaction() as connection:
            for query, rows in writes:
                for batch in batched(rows, WRITE_BATCH_SIZE):
                    # The engine refuses a parameter that the query does not use.
                    names_graph = "$graph_id" in query
                    connection.execute(
                        query,
                        {"rows": list(batch), **({"graph_id": graph_id} if names_graph else {})},
                    )

    def entity_graph(self, graph_id: str) -> EntityGraph:
        return entity_graph_of(
            passages=self._read(entity_queries.READ_PASSAGES_QUERY, graph_id=graph_id),
            mentions=self._read(entity_queries.READ_MENTIONS_QUERY, graph_id=graph_id),
            facts=self._read(entity_queries.READ_FACTS_QUERY, graph_id=graph_id),
            similar=self._read(entity_queries.READ_SIMILAR_QUERY, graph_id=graph_id),
        )

    def delete_entity_graph(self, graph_id: str) -> None:
        with self._transaction() as connection:
            for query in (
                entity_queries.DELETE_ENTITIES_QUERY,
                entity_queries.DELETE_PASSAGES_QUERY,
            ):
                connection.execute(query, {"graph_id": graph_id})

    def list_knowledge_base_ids(self) -> Sequence[str]:
        return [
            str(knowledge_base_id)
            for (knowledge_base_id,) in self._read(LIST_KNOWLEDGE_BASE_IDS_QUERY)
        ]

    def neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        rows = self._read(
            NEIGHBORS_QUERY,
            frontier_ids=[_node_id(knowledge_base_id, path) for path in frontier],
            visited_ids=[_node_id(knowledge_base_id, path) for path in visited],
        )
        return [
            GraphNode(
                path=str(path),
                title=str(title) if title else None,
                concept_type=str(concept_type) if concept_type else None,
                hops=hop,
            )
            for path, title, concept_type in rows
        ]

    def links_among(self, knowledge_base_id: str, node_paths: list[str]) -> list[ConceptLink]:
        rows = self._read(
            EDGES_QUERY, node_ids=[_node_id(knowledge_base_id, path) for path in node_paths]
        )
        return [ConceptLink(source=str(source), target=str(target)) for source, target in rows]

    def _read(self, query: str, **parameters: object) -> list[Row]:
        with Connection(self._shared.database) as connection:
            return _rows(connection, query, parameters)

    def _write(self, query: str, **parameters: object) -> list[Row]:
        with self._transaction() as connection:
            return _rows(connection, query, parameters)

    @contextmanager
    def _transaction(self) -> Generator[Connection, None, None]:
        """One writer at a time: the engine rejects a second write transaction."""
        with self._shared.write_lock, Connection(self._shared.database) as connection:
            connection.execute("BEGIN TRANSACTION")
            try:
                yield connection
            except BaseException:
                # The engine already ended the transaction when one of its statements failed.
                with suppress(RuntimeError):
                    connection.execute("ROLLBACK")
                raise
            connection.execute("COMMIT")
