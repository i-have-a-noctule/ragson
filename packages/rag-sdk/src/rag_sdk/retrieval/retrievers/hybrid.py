from collections.abc import Sequence
from typing import override

from rag_sdk.core.latency import measure_latency
from rag_sdk.core.schemas import ModelUsage, summed_usage
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.schemas import (
    FusionDetails,
    HybridRetrievalConfig,
    RankedList,
    Ranking,
    RetrievalRequest,
    RetrievalResult,
    RetrieverName,
)
from rag_sdk.tracing.base import TracingRuntime


def ranked_lists_of(
    results: Sequence[RetrievalResult], labels: Sequence[str]
) -> tuple[RankedList, ...]:
    return tuple(
        RankedList(label=label, top_k=result.top_k, chunks=result.chunks)
        for label, result in zip(labels, results, strict=True)
    )


def total_usage(results: Sequence[RetrievalResult]) -> ModelUsage:
    return summed_usage(result.usage for result in results)


class HybridRetriever(Retriever):
    name = RetrieverName.HYBRID

    def __init__(
        self,
        *,
        retrievers: Sequence[Retriever],
        rank_fusion: RankFusion,
        config: HybridRetrievalConfig,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._retrievers = tuple(retrievers)
        self._rank_fusion = rank_fusion
        self._config = config

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        component_request = request.model_copy(
            update={"top_k": self._config.candidate_count_per_retriever or request.top_k}
        )
        results = [retriever.retrieve(component_request) for retriever in self._retrievers]
        with measure_latency("candidate_ranking"):
            fusion = self._rank_fusion.fuse(
                FusionRequest(ranked_lists=tuple(result.chunks for result in results))
            )
        return Ranking(
            candidates=fusion.chunks,
            details=FusionDetails(
                method=self._rank_fusion.name,
                smoothing_constant=self._rank_fusion.smoothing_constant,
                ranked_lists=ranked_lists_of(results, [result.retriever for result in results]),
            ),
            usage=total_usage(results),
        )
