# pyright: reportUnknownMemberType=false
import asyncio
from collections.abc import Sequence
from typing import ClassVar, LiteralString, override

from neo4j import AsyncGraphDatabase, AsyncSession
from neo4j.exceptions import DriverError, Neo4jError

from ragson_sdk.core.logging import get_logger
from ragson_sdk.entity_graphs.schemas import EntityGraph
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
from ragson_sdk.graph_stores.entity_graph_cypher import (
    delete_entity_graph,
    read_entity_graph,
    write_entity_graph,
)
from ragson_sdk.graph_stores.entity_graph_rows import GraphRow
from ragson_sdk.graph_stores.schemas import (
    EntityGraphWriteRequest,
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
ENTITY_INDEX_QUERY = """
CREATE INDEX entity_graph_name IF NOT EXISTS
FOR (e:Entity) ON (e.graph_id, e.name)
"""
PASSAGE_INDEX_QUERY = """
CREATE INDEX passage_graph_chunk IF NOT EXISTS
FOR (p:Passage) ON (p.graph_id, p.chunk_id)
"""
ENTITY_GRAPH_PAGE_SIZE = 50_000


class Neo4jGraphStore(GraphStore):
    name = GraphStoreName.NEO4J
    vendor_errors = (Neo4jError, DriverError)
    index_queries: ClassVar[tuple[LiteralString, ...]] = (
        CONCEPT_INDEX_QUERY,
        ENTITY_INDEX_QUERY,
        PASSAGE_INDEX_QUERY,
    )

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
        self._driver = AsyncGraphDatabase.driver(uri, auth=_auth_of(user, password))
        self._database = database
        self._indexes_lock = asyncio.Lock()
        self._indexes_attempted = False

    @override
    async def _ping(self) -> bool:
        await self._driver.verify_connectivity()
        return True

    @override
    async def _server_version(self) -> str | None:
        agent = (await self._driver.get_server_info()).agent
        return agent.partition(SERVER_AGENT_SEPARATOR)[2] or agent

    @override
    async def _close(self) -> None:
        await self._driver.close()

    @override
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        async with await self._session() as session:
            result = await session.run(
                UPSERT_CONCEPTS_QUERY,
                knowledge_base_id=request.knowledge_base_id,
                concepts=concept_rows(request.concepts),
            )
            await result.consume()

    @override
    async def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        link_rows = [{"source": link.source, "target": link.target} for link in request.links]
        async with await self._session() as session:
            result = await session.run(
                UPSERT_LINKS_QUERY, knowledge_base_id=request.knowledge_base_id, links=link_rows
            )
            summary = await result.consume()
        return summary.counters.relationships_created

    @override
    async def _prune_concepts(self, request: GraphPruneRequest) -> int:
        async with await self._session() as session:
            result = await session.run(
                DELETE_MISSING_QUERY,
                knowledge_base_id=request.knowledge_base_id,
                keep_paths=list(request.keep_paths),
            )
            deletion = await result.single()
        return int(deletion["deleted"]) if deletion else 0

    @override
    async def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        return await neighborhood_by_hops(
            request, neighbors_of=self._neighbors_of, links_among=self._links_among
        )

    @override
    async def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        async with await self._session() as session:
            result = await session.run(
                CONCEPT_HASHES_QUERY, knowledge_base_id=request.knowledge_base_id
            )
            records = await result.data()
        return GraphConceptHashes(
            content_hashes_by_path={
                str(record["path"]): str(record["content_hash"]) for record in records
            }
        )

    @override
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        async with await self._session() as session:
            result = await session.run(
                DELETE_KNOWLEDGE_BASE_QUERY, knowledge_base_id=knowledge_base_id
            )
            await result.consume()

    @override
    async def _write_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        await write_entity_graph(self._graph_rows, graph_id=request.graph_id, graph=request.graph)

    @override
    async def _entity_graph(self, graph_id: str) -> EntityGraph:
        return await read_entity_graph(
            self._graph_rows, graph_id=graph_id, page_size=ENTITY_GRAPH_PAGE_SIZE
        )

    @override
    async def _delete_entity_graph(self, graph_id: str) -> None:
        await delete_entity_graph(self._graph_rows, graph_id=graph_id)

    @override
    async def _list_knowledge_base_ids(self) -> Sequence[str]:
        async with await self._session() as session:
            result = await session.run(LIST_KNOWLEDGE_BASE_IDS_QUERY)
            records = await result.data()
        return [str(record["knowledge_base_id"]) for record in records]

    async def _neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        async with await self._session() as session:
            result = await session.run(
                NEIGHBORS_QUERY,
                knowledge_base_id=knowledge_base_id,
                frontier=frontier,
                visited=visited,
            )
            records = await result.data()
        return [
            GraphNode(
                path=str(record["path"]),
                title=record["title"],
                concept_type=record["type"],
                hops=hop,
            )
            for record in records
        ]

    async def _links_among(
        self, knowledge_base_id: str, node_paths: list[str]
    ) -> list[ConceptLink]:
        async with await self._session() as session:
            result = await session.run(
                EDGES_QUERY, knowledge_base_id=knowledge_base_id, node_paths=node_paths
            )
            records = await result.data()
        return [
            ConceptLink(source=str(record["source"]), target=str(record["target"]))
            for record in records
        ]

    async def _graph_rows(self, query: LiteralString, **parameters: object) -> list[GraphRow]:
        async with await self._session() as session:
            result = await session.run(query, parameters)
            return list(await result.values())

    async def _session(self) -> AsyncSession:
        await self._create_indexes_once()
        return self._driver.session(database=self._database)

    async def _create_indexes_once(self) -> None:
        async with self._indexes_lock:
            if self._indexes_attempted:
                return
            for index_query in self.index_queries:
                try:
                    async with self._driver.session(database=self._database) as session:
                        result = await session.run(index_query)
                        await result.consume()
                except Neo4jError as error:
                    logger.warning("neo4j_index_not_created", error=str(error))
            self._indexes_attempted = True


def _auth_of(user: str, password: str) -> tuple[str, str] | None:
    return (user, password) if password else None
