# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
import asyncio
from collections.abc import AsyncIterator, Sequence
from typing import ClassVar, LiteralString, override

from falkordb.asyncio import FalkorDB
from falkordb.asyncio.graph import AsyncGraph
from falkordb.asyncio.query_result import QueryResult
from pydantic import TypeAdapter
from redis.asyncio import Redis
from redis.exceptions import RedisError, ResponseError

from ragson_sdk.core.blocking import BlockingPool, run_blocking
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
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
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

# Every knowledge base lives in this one graph, as in the Neo4j store.
GRAPH_NAME = "ragson"
GRAPH_MODULE_NAME = "graph"
INDEX_QUERIES = (
    "CREATE INDEX FOR (c:Concept) ON (c.knowledge_base_id, c.path)",
    "CREATE INDEX FOR (e:Entity) ON (e.graph_id, e.name)",
    "CREATE INDEX FOR (p:Passage) ON (p.graph_id, p.chunk_id)",
)
ALREADY_INDEXED_MESSAGE = "already indexed"
CONNECT_TIMEOUT_SECONDS = 10
# The server stops a query after one second by default.
QUERY_TIMEOUT_MILLISECONDS = 30_000
RESPONSE_TIMEOUT_SECONDS = 60
# The server silently cuts a result at 10,000 rows by default, and a large knowledge base has
# more concepts than that.
CONCEPT_PAGE_SIZE = 5_000
ENTITY_GRAPH_PAGE_SIZE = 10_000
CONCEPT_HASHES_PAGE_QUERY = f"{CONCEPT_HASHES_QUERY} ORDER BY path SKIP $skip LIMIT $limit"

Row = list[str | None]
rows_adapter = TypeAdapter(list[Row])


def _version_text(module_version: int) -> str:
    """The server packs its version in one number: 60201 is 6.2.1."""
    major, rest = divmod(module_version, 10_000)
    minor, patch = divmod(rest, 100)
    return f"{major}.{minor}.{patch}"


class FalkorDbGraphStore(GraphStore):
    name: ClassVar[GraphStoreName] = GraphStoreName.FALKORDB
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (RedisError,)
    _graph: AsyncGraph

    def __init__(
        self,
        *,
        uri: str,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._uri = uri
        self._user = user
        self._password = password
        self._client: FalkorDB | None = None
        self._indexes_lock = asyncio.Lock()
        self._indexes_attempted = False

    @override
    async def _connect(self) -> None:
        try:
            # The constructor makes one sync call to find out whether the server is a cluster.
            self._client = await run_blocking(BlockingPool.SYNC_STORE, self._opened_client)
        except ValueError as error:
            raise GraphStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error
        self._graph = self._client.select_graph(GRAPH_NAME)

    def _opened_client(self) -> FalkorDB:
        return FalkorDB.from_url(
            self._uri,
            username=self._user or None,
            password=self._password or None,
            socket_connect_timeout=CONNECT_TIMEOUT_SECONDS,
            socket_timeout=RESPONSE_TIMEOUT_SECONDS,
        )

    @override
    async def _ping(self) -> bool:
        return bool(await self._graph.client.connection.ping())

    @override
    async def _server_version(self) -> str | None:
        return next(
            (
                _version_text(int(module["ver"]))
                for module in await self._graph.client.connection.module_list()
                if module["name"] == GRAPH_MODULE_NAME
            ),
            None,
        )

    @override
    async def _close(self) -> None:
        if self._client is None:
            return
        await self._client.aclose()
        # `from_url` hands the client a ready pool, and the client closes only a pool of its own.
        connection = self._client.connection
        if isinstance(connection, Redis):
            await connection.connection_pool.disconnect()

    @override
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        await self._run(
            UPSERT_CONCEPTS_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            concepts=concept_rows(request.concepts),
        )

    @override
    async def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        link_rows = [{"source": link.source, "target": link.target} for link in request.links]
        written = await self._run(
            UPSERT_LINKS_QUERY, knowledge_base_id=request.knowledge_base_id, links=link_rows
        )
        return int(written.relationships_created)

    @override
    async def _prune_concepts(self, request: GraphPruneRequest) -> int:
        deleted = await self._run(
            DELETE_MISSING_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            keep_paths=list(request.keep_paths),
        )
        return int(deleted.nodes_deleted)

    @override
    async def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        return await neighborhood_by_hops(
            request, neighbors_of=self._neighbors_of, links_among=self._links_among
        )

    @override
    async def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        return GraphConceptHashes(
            content_hashes_by_path={
                str(path): str(content_hash)
                async for path, content_hash in self._concept_hash_rows(request.knowledge_base_id)
            }
        )

    @override
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        await self._run(DELETE_KNOWLEDGE_BASE_QUERY, knowledge_base_id=knowledge_base_id)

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
        return [
            str(knowledge_base_id)
            for (knowledge_base_id,) in await self._rows(LIST_KNOWLEDGE_BASE_IDS_QUERY)
        ]

    async def _neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        return [
            GraphNode(path=str(path), title=title, concept_type=concept_type, hops=hop)
            for path, title, concept_type in await self._rows(
                NEIGHBORS_QUERY,
                knowledge_base_id=knowledge_base_id,
                frontier=frontier,
                visited=visited,
            )
        ]

    async def _links_among(
        self, knowledge_base_id: str, node_paths: list[str]
    ) -> list[ConceptLink]:
        return [
            ConceptLink(source=str(source), target=str(target))
            for source, target in await self._rows(
                EDGES_QUERY, knowledge_base_id=knowledge_base_id, node_paths=node_paths
            )
        ]

    async def _concept_hash_rows(self, knowledge_base_id: str) -> AsyncIterator[Row]:
        skip = 0
        while True:
            page = await self._rows(
                CONCEPT_HASHES_PAGE_QUERY,
                knowledge_base_id=knowledge_base_id,
                skip=skip,
                limit=CONCEPT_PAGE_SIZE,
            )
            for row in page:
                yield row
            if len(page) < CONCEPT_PAGE_SIZE:
                return
            skip += CONCEPT_PAGE_SIZE

    async def _rows(self, query: str, **parameters: object) -> list[Row]:
        result = await self._run(query, **parameters)
        return rows_adapter.validate_python(result.result_set)

    async def _graph_rows(self, query: LiteralString, **parameters: object) -> list[GraphRow]:
        return list((await self._run(query, **parameters)).result_set)

    async def _run(self, query: str, **parameters: object) -> QueryResult:
        await self._create_indexes_once()
        # Not `ro_query`, even for a read: it fails while the graph does not exist, and a new
        # install has no graph.
        return await self._graph.query(query, parameters, timeout=QUERY_TIMEOUT_MILLISECONDS)

    async def _create_indexes_once(self) -> None:
        async with self._indexes_lock:
            if self._indexes_attempted:
                return
            for index_query in INDEX_QUERIES:
                try:
                    await self._graph.query(index_query)
                except ResponseError as error:
                    if ALREADY_INDEXED_MESSAGE not in str(error):
                        logger.warning("falkordb_index_not_created", error=str(error))
            self._indexes_attempted = True
