from collections.abc import Sequence
from functools import partial
from typing import override

from rag_sdk.core.fan_out import fan_out
from rag_sdk.core.latency import measure_latency
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest
from rag_sdk.query_transformation.base import QueryTransformer
from rag_sdk.query_transformation.schemas import TransformRequest
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.retrievers.hybrid import ranked_lists_of, total_usage
from rag_sdk.retrieval.schemas import (
    FusionDetails,
    QueryExpansionDetails,
    Ranking,
    RetrievalRequest,
    RetrieverName,
    TransformedQueryConfig,
)
from rag_sdk.tracing.base import TracingRuntime


def queries_to_search(
    question: str, variants: Sequence[str], *, include_original_query: bool
) -> tuple[str, ...]:
    searches_original_query = include_original_query or not variants
    return (question, *variants) if searches_original_query else tuple(variants)


class TransformedQueryRetriever(Retriever):
    """Searches every query a transformer writes with one base retriever, then fuses the lists."""

    name = RetrieverName.QUERY_EXPANSION

    def __init__(
        self,
        *,
        transformer: QueryTransformer,
        base_retriever: Retriever,
        rank_fusion: RankFusion,
        config: TransformedQueryConfig,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._transformer = transformer
        self._base_retriever = base_retriever
        self._rank_fusion = rank_fusion
        self._config = config

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        variants = self._transformer.transform(
            TransformRequest(query=request.query, variant_count=self._config.variant_count)
        )
        query_texts = queries_to_search(
            request.query,
            variants.queries,
            include_original_query=self._config.include_original_query,
        )
        query_results = fan_out(
            [
                partial(
                    self._base_retriever.retrieve,
                    request.model_copy(
                        update={
                            "query": query_text,
                            "top_k": self._config.candidate_count_per_query,
                        }
                    ),
                )
                for query_text in query_texts
            ]
        )
        with measure_latency("candidate_ranking"):
            fusion = self._rank_fusion.fuse(
                FusionRequest(ranked_lists=tuple(result.chunks for result in query_results))
            )
        return Ranking(
            candidates=fusion.chunks,
            details=QueryExpansionDetails(
                transformer=self._transformer.name,
                requested_variants=self._config.variant_count,
                variants=variants.queries,
                fusion=FusionDetails(
                    method=self._rank_fusion.name,
                    smoothing_constant=self._rank_fusion.smoothing_constant,
                    ranked_lists=ranked_lists_of(query_results, query_texts),
                ),
            ),
            usage=variants.usage.plus(total_usage(query_results)),
        )
