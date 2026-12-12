# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
import threading
from collections.abc import Iterator, Sequence
from typing import ClassVar, override

from falkordb import FalkorDB
from falkordb.query_result import QueryResult
from pydantic import TypeAdapter
from redis import Redis
from redis.exceptions import RedisError, ResponseError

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
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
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

# Every knowledge base lives in this one graph, as in the Neo4j store.
GRAPH_NAME = "ragson"
GRAPH_MODULE_NAME = "graph"
CONCEPT_INDEX_QUERY = "CREATE INDEX FOR (c:Concept) ON (c.knowledge_base_id, c.path)"
ALREADY_INDEXED_MESSAGE = "already indexed"
CONNECT_TIMEOUT_SECONDS = 10
# The server stops a query after one second by default.
QUERY_TIMEOUT_MILLISECONDS = 30_000
RESPONSE_TIMEOUT_SECONDS = 60
# The server silently cuts a result at 10,000 rows by default, and a large knowledge base has
# more concepts than that.
CONCEPT_PAGE_SIZE = 5_000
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

    def __init__(
        self,
        *,
        uri: str,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._client = FalkorDB.from_url(
                uri,
                username=user or None,
                password=password or None,
                socket_connect_timeout=CONNECT_TIMEOUT_SECONDS,
                socket_timeout=RESPONSE_TIMEOUT_SECONDS,
            )
        except (RedisError, ValueError) as error:
            raise GraphStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error
        self._graph = self._client.select_graph(GRAPH_NAME)
        self._concept_index_lock = threading.Lock()
        self._concept_index_attempted = False

    @override
    def _ping(self) -> bool:
        return bool(self._client.connection.ping())

    @override
    def _server_version(self) -> str | None:
        return next(
            (
                _version_text(int(module["ver"]))
                for module in self._client.connection.module_list()
                if module["name"] == GRAPH_MODULE_NAME
            ),
            None,
        )

    @override
    def _close(self) -> None:
        self._client.close()
        # `from_url` hands the client a ready pool, and the client closes only a pool of its own.
        connection = self._client.connection
        if isinstance(connection, Redis):
            connection.connection_pool.disconnect()

    @override
    def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        self._run(
            UPSERT_CONCEPTS_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            concepts=concept_rows(request.concepts),
        )

    @override
    def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        link_rows = [{"source": link.source, "target": link.target} for link in request.links]
        written = self._run(
            UPSERT_LINKS_QUERY, knowledge_base_id=request.knowledge_base_id, links=link_rows
        )
        return int(written.relationships_created)

    @override
    def _prune_concepts(self, request: GraphPruneRequest) -> int:
        deleted = self._run(
            DELETE_MISSING_QUERY,
            knowledge_base_id=request.knowledge_base_id,
            keep_paths=list(request.keep_paths),
        )
        return int(deleted.nodes_deleted)

    @override
    def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        return neighborhood_by_hops(
            request, neighbors_of=self._neighbors_of, links_among=self._links_among
        )

    @override
    def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        return GraphConceptHashes(
            content_hashes_by_path={
                str(path): str(content_hash)
                for path, content_hash in self._concept_hash_rows(request.knowledge_base_id)
            }
        )

    @override
    def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        self._run(DELETE_KNOWLEDGE_BASE_QUERY, knowledge_base_id=knowledge_base_id)

    @override
    def _list_knowledge_base_ids(self) -> Sequence[str]:
        return [
            str(knowledge_base_id)
            for (knowledge_base_id,) in self._rows(LIST_KNOWLEDGE_BASE_IDS_QUERY)
        ]

    def _neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        return [
            GraphNode(path=str(path), title=title, concept_type=concept_type, hops=hop)
            for path, title, concept_type in self._rows(
                NEIGHBORS_QUERY,
                knowledge_base_id=knowledge_base_id,
                frontier=frontier,
                visited=visited,
            )
        ]

    def _links_among(self, knowledge_base_id: str, node_paths: list[str]) -> list[ConceptLink]:
        return [
            ConceptLink(source=str(source), target=str(target))
            for source, target in self._rows(
                EDGES_QUERY, knowledge_base_id=knowledge_base_id, node_paths=node_paths
            )
        ]

    def _concept_hash_rows(self, knowledge_base_id: str) -> Iterator[Row]:
        skip = 0
        while True:
            page = self._rows(
                CONCEPT_HASHES_PAGE_QUERY,
                knowledge_base_id=knowledge_base_id,
                skip=skip,
                limit=CONCEPT_PAGE_SIZE,
            )
            yield from page
            if len(page) < CONCEPT_PAGE_SIZE:
                return
            skip += CONCEPT_PAGE_SIZE

    def _rows(self, query: str, **parameters: object) -> list[Row]:
        return rows_adapter.validate_python(self._run(query, **parameters).result_set)

    def _run(self, query: str, **parameters: object) -> QueryResult:
        self._create_concept_index_once()
        # Not `ro_query`, even for a read: it fails while the graph does not exist, and a new
        # install has no graph.
        return self._graph.query(query, parameters, timeout=QUERY_TIMEOUT_MILLISECONDS)

    def _create_concept_index_once(self) -> None:
        with self._concept_index_lock:
            if self._concept_index_attempted:
                return
            try:
                self._graph.query(CONCEPT_INDEX_QUERY)
            except ResponseError as error:
                if ALREADY_INDEXED_MESSAGE not in str(error):
                    logger.warning("falkordb_concept_index_not_created", error=str(error))
            self._concept_index_attempted = True
