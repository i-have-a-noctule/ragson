from collections.abc import Callable, Sequence
from pathlib import Path
from typing import ClassVar, override

import ladybug

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.graph_stores.base import GraphStore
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
from ragson_sdk.integrations.ladybug.database import LadybugDatabase
from ragson_sdk.knowledge.schemas import ConceptLink
from ragson_sdk.tracing.base import TracingRuntime


async def _in_thread[ResultT, **ParametersT](
    function: Callable[ParametersT, ResultT],
    *arguments: ParametersT.args,
    **keyword_arguments: ParametersT.kwargs,
) -> ResultT:
    """A cancel waits for the query: a close under a running query would crash the engine."""
    return await finish_before_cancel(
        run_blocking(BlockingPool.SYNC_STORE, function, *arguments, **keyword_arguments)
    )


class LadybugGraphStore(GraphStore):
    name: ClassVar[GraphStoreName] = GraphStoreName.LADYBUG
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (RuntimeError, OSError)

    def __init__(self, *, directory: Path, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._database = LadybugDatabase(directory=directory)

    @override
    async def _connect(self) -> None:
        await _in_thread(self._database.open)

    @override
    async def _ping(self) -> bool:
        return await _in_thread(self._database.ping)

    @override
    async def _server_version(self) -> str | None:
        return str(ladybug.__version__)

    @override
    async def _close(self) -> None:
        await _in_thread(self._database.close)

    @override
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        await _in_thread(self._database.upsert_concepts, request)

    @override
    async def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        return await _in_thread(self._database.upsert_links, request)

    @override
    async def _prune_concepts(self, request: GraphPruneRequest) -> int:
        return await _in_thread(self._database.prune_concepts, request)

    @override
    async def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        return await _in_thread(self._database.concept_hashes, request)

    @override
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        await _in_thread(self._database.delete_knowledge_base, knowledge_base_id)

    @override
    async def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        return await neighborhood_by_hops(
            request, neighbors_of=self._neighbors_of, links_among=self._links_among
        )

    @override
    async def _write_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        await _in_thread(self._database.write_entity_graph, request)

    @override
    async def _entity_graph(self, graph_id: str) -> EntityGraph:
        return await _in_thread(self._database.entity_graph, graph_id)

    @override
    async def _delete_entity_graph(self, graph_id: str) -> None:
        await _in_thread(self._database.delete_entity_graph, graph_id)

    @override
    async def _list_knowledge_base_ids(self) -> Sequence[str]:
        return await _in_thread(self._database.list_knowledge_base_ids)

    async def _neighbors_of(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> list[GraphNode]:
        return await _in_thread(
            self._database.neighbors_of, knowledge_base_id, frontier, visited, hop
        )

    async def _links_among(
        self, knowledge_base_id: str, node_paths: list[str]
    ) -> list[ConceptLink]:
        return await _in_thread(self._database.links_among, knowledge_base_id, node_paths)
