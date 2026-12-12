# pyright: reportUnknownMemberType=false
import threading
from collections.abc import Sequence
from typing import ClassVar, LiteralString, override

from neo4j import GraphDatabase, Session
from neo4j.exceptions import DriverError, Neo4jError

from ragson_sdk.core.logging import get_logger
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.cypher import (
    CONCEPT_HASHES_QUERY,
    DELETE_KNOWLEDGE_BASE_QUERY,
    DELETE_MISSING_QUERY,
    EDGES_QUERY,
    LIST_KNOWLEDGE_BASE_IDS_QUERY,
    NEIGHBORS_QUERY,
    UPSERT_CONCEPTS_QUERY,
    UPSERT_LINKS_QUERY,
    concept_rows,
)
from ragson_sdk.graph_stores.schemas import (
    GraphConceptHashes,
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphNeighborhood,
    GraphNode,
    GraphPruneRequest,
    GraphStoreName,
    NeighborhoodRequest,
)
from ragson_sdk.graph_stores.traversal import neighborhood_by_hops
from ragson_sdk.knowledge.schemas import ConceptLink
from ragson_sdk.tracing.base import TracingRuntime

logger = get_logger(__name__)

SERVER_AGENT_SEPARATOR = "/"

CONCEPT_INDEX_QUERY = """
CREATE INDEX concept_knowledge_base_path IF NOT EXISTS
FOR (c:Concept) ON (c.knowledge_base_id, c.path)
"""


class Neo4jGraphStore(GraphStore):
    name = GraphStoreName.NEO4J
    vendor_errors = (Neo4jError, DriverError)
    concept_index_query: ClassVar[LiteralString] = CONCEPT_INDEX_QUERY

    def __init__(
        self,
        *,
        uri: str,
        user: str,
        password: str,
        database: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._driver = GraphDatabase.driver(uri, auth=_auth_of(user, password))
        self._database = database
        self._concept_index_lock = threading.Lock()
        self._concept_index_attempted = False

    @override
    def _ping(self) -> bool:
        self._driver.verify_connectivity()
        return True

    @override
    def _server_version(self) -> str | None:
        agent = self._driver.get_server_info().agent
        return agent.partition(SERVER_AGENT_SEPARATOR)[2] or agent

    @override
    def _close(self) -> None:
        self._driver.close()

    @override
    def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        with self._session() as session:
            session.run(
                UPSERT_CONCEPTS_QUERY,
                knowledge_base_id=request.knowledge_base_id,
                concepts=concept_rows(request.concepts),
            ).consume()

    @override
    def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        link_rows = [{"source": link.source, "target": link.target} for link in request.links]
        with self._session() as session:
            summary = session.run(
                UPSERT_LINKS_QUERY, knowledge_base_id=request.knowledge_base_id, links=link_rows
            ).consume()
        return summary.counters.relationships_created

    @override
    def _prune_concepts(self, request: GraphPruneRequest) -> int:
        with self._session() as session:
            deletion = session.run(
                DELETE_MISSING_QUERY,
                knowledge_base_id=request.knowledge_base_id,
                keep_paths=list(request.keep_paths),
            ).single()
        return int(deletion["deleted"]) if deletion else 0

    @override
    def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        return neighborhood_by_hops(
            request, neighbors_of=self._neighbors_of, links_among=self._links_among
        )

    @override
    def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        with self._session() as session:
            records = session.run(
                CONCEPT_HASHES_QUERY, knowledge_base_id=request.knowledge_base_id
            ).data()
        return GraphConceptHashes(
            content_hashes_by_path={
                str(record["path"]): str(record["content_hash"]) for record in records
            }
        )

    @override
    def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        with self._session() as session:
            session.run(DELETE_KNOWLEDGE_BASE_QUERY, knowledge_base_id=knowledge_base_id).consume()

    @override
    def _list_knowledge_base_ids(self) -> Sequence[str]:
        with self._session() as session:
            records = session.run(LIST_KNOWLEDGE_BASE_IDS_QUERY).data()
        return [str(record["knowledge_base_id"]) for record in records]

    def _neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        with self._session() as session:
            records = session.run(
                NEIGHBORS_QUERY,
                knowledge_base_id=knowledge_base_id,
                frontier=frontier,
                visited=visited,
            ).data()
        return [
            GraphNode(
                path=str(record["path"]),
                title=record["title"],
                concept_type=record["type"],
                hops=hop,
            )
            for record in records
        ]

    def _links_among(self, knowledge_base_id: str, node_paths: list[str]) -> list[ConceptLink]:
        with self._session() as session:
            records = session.run(
                EDGES_QUERY, knowledge_base_id=knowledge_base_id, node_paths=node_paths
            ).data()
        return [
            ConceptLink(source=str(record["source"]), target=str(record["target"]))
            for record in records
        ]

    def _session(self) -> Session:
        self._create_concept_index_once()
        return self._driver.session(database=self._database)

    def _create_concept_index_once(self) -> None:
        with self._concept_index_lock:
            if self._concept_index_attempted:
                return
            try:
                with self._driver.session(database=self._database) as session:
                    session.run(self.concept_index_query).consume()
            except Neo4jError as error:
                logger.warning("neo4j_concept_index_not_created", error=str(error))
            self._concept_index_attempted = True


def _auth_of(user: str, password: str) -> tuple[str, str] | None:
    return (user, password) if password else None
