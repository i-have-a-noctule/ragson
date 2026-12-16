from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
from ragson_sdk.graph_stores.schemas import (
    EntityGraphCopyRequest,
    EntityGraphWriteRequest,
    GraphConceptHashes,
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphNeighborhood,
    GraphPruneRequest,
    GraphStoreName,
    NeighborhoodRequest,
)
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

NO_LINKS_CREATED = 0


class GraphStore(ManagedClient):
    family: ClassVar[str] = "graph_store"
    name: ClassVar[GraphStoreName]
    operation_error = GraphStoreOperationError

    @final
    async def upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        if not request.concepts:
            return
        span = self._span("upsert_concepts", request.knowledge_base_id, len(request.concepts))
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("upsert_concepts", GraphStoreOperationError),
        ):
            await self._upsert_concepts(request)

    @final
    async def upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        if not request.links:
            return NO_LINKS_CREATED
        span = self._span("upsert_links", request.knowledge_base_id, len(request.links))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("upsert_links", GraphStoreOperationError),
        ):
            links_created = await self._upsert_links(request)
            observation.update(ObservationUpdate(metadata={"links_created": links_created}))
            return links_created

    @final
    async def prune_concepts(self, request: GraphPruneRequest) -> int:
        span = self._span("prune_concepts", request.knowledge_base_id, len(request.keep_paths))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("prune_concepts", GraphStoreOperationError),
        ):
            concepts_deleted = await self._prune_concepts(request)
            observation.update(ObservationUpdate(metadata={"concepts_deleted": concepts_deleted}))
            return concepts_deleted

    @final
    async def neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        span = self._span("neighborhood", request.knowledge_base_id, len(request.seed_paths))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("neighborhood", GraphStoreOperationError),
        ):
            neighborhood = await self._neighborhood(request)
            observation.update(
                ObservationUpdate(
                    metadata={"nodes": len(neighborhood.nodes), "links": len(neighborhood.links)}
                )
            )
            return neighborhood

    @final
    async def concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        span = self._span("concept_hashes", request.knowledge_base_id, 0)
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("concept_hashes", GraphStoreOperationError),
        ):
            concept_hashes = await self._concept_hashes(request)
            observation.update(
                ObservationUpdate(metadata={"concepts": len(concept_hashes.content_hashes_by_path)})
            )
            return concept_hashes

    @final
    async def delete_knowledge_base(self, knowledge_base_id: str) -> None:
        span = self._span("delete_knowledge_base", knowledge_base_id, 0)
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("delete_knowledge_base", GraphStoreOperationError),
        ):
            await self._delete_knowledge_base(knowledge_base_id)

    @final
    async def replace_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        """Writes the whole graph of one index in place of the old one."""
        span = self._span(
            "replace_entity_graph", request.knowledge_base_id, len(request.graph.facts)
        )
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("replace_entity_graph", GraphStoreOperationError),
        ):
            await self._delete_entity_graph(request.graph_id)
            await self._write_entity_graph(request)

    @final
    async def entity_graph(self, graph_id: str) -> EntityGraph | None:
        with self._vendor_errors_wrapped("entity_graph", GraphStoreOperationError):
            graph = await self._entity_graph(graph_id)
        return graph if graph.passages else None

    @final
    async def copy_entity_graph(self, request: EntityGraphCopyRequest) -> None:
        """Replaces the target with the source; the target goes when the source has no graph."""
        graph = await self.entity_graph(request.source_graph_id)
        if graph is None:
            await self.delete_entity_graph(request.target_graph_id)
            return
        await self.replace_entity_graph(
            EntityGraphWriteRequest(
                knowledge_base_id=request.knowledge_base_id,
                graph_id=request.target_graph_id,
                graph=graph,
            )
        )

    @final
    async def delete_entity_graph(self, graph_id: str) -> None:
        with self._vendor_errors_wrapped("delete_entity_graph", GraphStoreOperationError):
            await self._delete_entity_graph(graph_id)

    @final
    async def list_knowledge_base_ids(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_knowledge_base_ids", GraphStoreOperationError):
            return tuple(sorted(await self._list_knowledge_base_ids()))

    @final
    def _span(self, operation: str, knowledge_base_id: str, item_count: int) -> SpanRequest:
        return SpanRequest(
            name=self.span_name(operation),
            metadata={
                "component": self.name,
                "knowledge_base_id": knowledge_base_id,
                "items": item_count,
            },
        )

    @abstractmethod
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None: ...

    @abstractmethod
    async def _upsert_links(self, request: GraphLinkUpsertRequest) -> int: ...

    @abstractmethod
    async def _prune_concepts(self, request: GraphPruneRequest) -> int: ...

    @abstractmethod
    async def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood: ...

    @abstractmethod
    async def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes: ...

    @abstractmethod
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None: ...

    @abstractmethod
    async def _write_entity_graph(self, request: EntityGraphWriteRequest) -> None: ...

    @abstractmethod
    async def _entity_graph(self, graph_id: str) -> EntityGraph: ...

    @abstractmethod
    async def _delete_entity_graph(self, graph_id: str) -> None: ...

    @abstractmethod
    async def _list_knowledge_base_ids(self) -> Sequence[str]: ...
