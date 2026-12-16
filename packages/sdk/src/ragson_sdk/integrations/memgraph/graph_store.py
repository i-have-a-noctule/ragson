# pyright: reportUnknownMemberType=false
from typing import ClassVar, LiteralString, override

from ragson_sdk.graph_stores.schemas import GraphStoreName
from ragson_sdk.integrations.neo4j.graph_store import Neo4jGraphStore

MEMGRAPH_INDEX_QUERIES: tuple[LiteralString, ...] = (
    "CREATE INDEX ON :Concept(knowledge_base_id, path)",
    "CREATE INDEX ON :Entity(graph_id, name)",
    "CREATE INDEX ON :Passage(graph_id, chunk_id)",
)
SHOW_VERSION_QUERY = "SHOW VERSION"


class MemgraphGraphStore(Neo4jGraphStore):
    name = GraphStoreName.MEMGRAPH
    index_queries: ClassVar[tuple[LiteralString, ...]] = MEMGRAPH_INDEX_QUERIES

    @override
    async def _server_version(self) -> str | None:
        async with self._driver.session() as session:
            result = await session.run(SHOW_VERSION_QUERY)
            version_record = await result.single(strict=True)
        return str(version_record[0])
