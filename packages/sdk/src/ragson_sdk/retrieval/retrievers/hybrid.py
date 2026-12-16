from collections.abc import Sequence
from functools import partial
from time import perf_counter
from typing import override

from ragson_sdk.core.fan_out import fan_out
from ragson_sdk.core.latency import elapsed_milliseconds_since, record_latency
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.schemas import FusionRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.errors import RetrieverDepthCountError, RetrieverWeightCountError
from ragson_sdk.retrieval.schemas import (
    FusionDetails,
    HybridRetrievalConfig,
    RankedList,
    Ranking,
    RetrievalRequest,
    RetrievalResult,
    RetrieverName,
)
from ragson_sdk.tracing.base import TracingRuntime


def ranked_lists_of(
    results: Sequence[RetrievalResult],
    labels: Sequence[str],
    weights: Sequence[float] | None = None,
) -> tuple[RankedList, ...]:
    list_weights = weights if weights is not None else (None,) * len(results)
    return tuple(
        RankedList(
            label=label,
            top_k=result.top_k,
            chunks=result.chunks,
            latency_ms=result.latency_ms,
            weight=weight,
        )
        for label, result, weight in zip(labels, results, list_weights, strict=True)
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
        retriever_weights = config.retriever_weights
        if retriever_weights is not None and len(retriever_weights) != len(retrievers):
            raise RetrieverWeightCountError(
                retriever_count=len(retrievers), weight_count=len(retriever_weights)
            )
        retriever_depths = config.candidate_counts_per_retriever
        if retriever_depths is not None and len(retriever_depths) != len(retrievers):
            raise RetrieverDepthCountError(
                retriever_count=len(retrievers), depth_count=len(retriever_depths)
            )
        self._retrievers = tuple(retrievers)
        self._rank_fusion = rank_fusion
        self._config = config

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        results = await fan_out(
            [
                partial(retriever.retrieve, request.model_copy(update={"top_k": depth}))
                for retriever, depth in zip(
                    self._retrievers, self._depths(request.top_k), strict=True
                )
            ]
        )
        fusion_started = perf_counter()
        fusion = self._rank_fusion.fuse(
            FusionRequest(
                ranked_lists=tuple(result.chunks for result in results),
                weights=self._config.retriever_weights,
            )
        )
        fusion_latency_ms = elapsed_milliseconds_since(fusion_started)
        record_latency("candidate_ranking", fusion_latency_ms)
        return Ranking(
            candidates=fusion.chunks,
            details=FusionDetails(
                method=self._rank_fusion.name,
                smoothing_constant=self._rank_fusion.smoothing_constant,
                ranked_lists=ranked_lists_of(
                    results,
                    [result.retriever for result in results],
                    self._config.retriever_weights,
                ),
                latency_ms=fusion_latency_ms,
            ),
            usage=total_usage(results),
        )

    def _depths(self, requested_top_k: int) -> tuple[int, ...]:
        if self._config.candidate_counts_per_retriever is not None:
            return self._config.candidate_counts_per_retriever
        shared_depth = self._config.candidate_count_per_retriever or requested_top_k
        return tuple(shared_depth for _ in self._retrievers)
