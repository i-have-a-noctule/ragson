from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.authoring.errors import TopicClusteringContractError
from ragson_sdk.authoring.schemas import (
    TopicClustererName,
    TopicClusteringRequest,
    TopicClusteringResult,
)
from ragson_sdk.core.component import Component
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class TopicClusterer(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[TopicClustererName]

    @final
    async def cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult:
        span = SpanRequest(
            name=self.span_name("cluster"),
            metadata={"component": self.name, "documents": len(request.documents)},
        )
        with self._tracing.span(span) as observation:
            clustering = await self._cluster(request)
            self._ensure_contract(request, clustering)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "clusters": clustering.cluster_count,
                        "silhouette": clustering.silhouette,
                    }
                )
            )
            return clustering

    def _ensure_contract(
        self, request: TopicClusteringRequest, clustering: TopicClusteringResult
    ) -> None:
        document_count = len(request.documents)
        labels_align = len(clustering.labels) == document_count
        terms_align = len(clustering.document_terms) == document_count
        matrix_is_square = len(clustering.similarities) == document_count and all(
            len(row) == document_count for row in clustering.similarities
        )
        labels_are_canonical = sorted(set(clustering.labels)) == list(
            range(clustering.cluster_count)
        )
        if not (labels_align and terms_align and matrix_is_square and labels_are_canonical):
            raise TopicClusteringContractError(
                clusterer=self.name,
                reason="labels, terms and similarities must align with the documents",
            )

    @abstractmethod
    async def _cluster(self, request: TopicClusteringRequest) -> TopicClusteringResult: ...
