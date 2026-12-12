from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
from ragson_sdk.graph_stores.schemas import (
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

    @final
    def upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        if not request.concepts:
            return
        span = self._span("upsert_concepts", request.knowledge_base_id, len(request.concepts))
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("upsert_concepts", GraphStoreOperationError),
        ):
            self._upsert_concepts(request)

    @final
    def upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        if not request.links:
            return NO_LINKS_CREATED
        span = self._span("upsert_links", request.knowledge_base_id, len(request.links))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("upsert_links", GraphStoreOperationError),
        ):
            links_created = self._upsert_links(request)
            observation.update(ObservationUpdate(metadata={"links_created": links_created}))
            return links_created

    @final
    def prune_concepts(self, request: GraphPruneRequest) -> int:
        span = self._span("prune_concepts", request.knowledge_base_id, len(request.keep_paths))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("prune_concepts", GraphStoreOperationError),
        ):
            concepts_deleted = self._prune_concepts(request)
            observation.update(ObservationUpdate(metadata={"concepts_deleted": concepts_deleted}))
            return concepts_deleted

    @final
    def neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        span = self._span("neighborhood", request.knowledge_base_id, len(request.seed_paths))
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("neighborhood", GraphStoreOperationError),
        ):
            neighborhood = self._neighborhood(request)
            observation.update(
                ObservationUpdate(
                    metadata={"nodes": len(neighborhood.nodes), "links": len(neighborhood.links)}
                )
            )
            return neighborhood

    @final
    def concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        span = self._span("concept_hashes", request.knowledge_base_id, 0)
        with (
            self._tracing.span(span) as observation,
            self._vendor_errors_wrapped("concept_hashes", GraphStoreOperationError),
        ):
            concept_hashes = self._concept_hashes(request)
            observation.update(
                ObservationUpdate(metadata={"concepts": len(concept_hashes.content_hashes_by_path)})
            )
            return concept_hashes

    @final
    def delete_knowledge_base(self, knowledge_base_id: str) -> None:
        span = self._span("delete_knowledge_base", knowledge_base_id, 0)
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("delete_knowledge_base", GraphStoreOperationError),
        ):
            self._delete_knowledge_base(knowledge_base_id)

    @final
    def list_knowledge_base_ids(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_knowledge_base_ids", GraphStoreOperationError):
            return tuple(sorted(self._list_knowledge_base_ids()))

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
    def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None: ...

    @abstractmethod
    def _upsert_links(self, request: GraphLinkUpsertRequest) -> int: ...

    @abstractmethod
    def _prune_concepts(self, request: GraphPruneRequest) -> int: ...

    @abstractmethod
    def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood: ...

    @abstractmethod
    def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes: ...

    @abstractmethod
    def _delete_knowledge_base(self, knowledge_base_id: str) -> None: ...

    @abstractmethod
    def _list_knowledge_base_ids(self) -> Sequence[str]: ...
