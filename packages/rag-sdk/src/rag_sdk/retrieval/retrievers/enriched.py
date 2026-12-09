from collections.abc import Sequence
from functools import partial
from typing import override

from rag_sdk.chunks.schemas import ConceptFilter
from rag_sdk.core.fan_out import fan_out
from rag_sdk.core.latency import measure_latency
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest
from rag_sdk.query_enrichment.chain import QueryEnrichmentChain
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.retrievers.hybrid import ranked_lists_of, total_usage
from rag_sdk.retrieval.schemas import (
    EnrichmentDetails,
    FusionDetails,
    Ranking,
    RetrievalRequest,
    RetrievalResult,
    RetrieverName,
)
from rag_sdk.tracing.base import TracingRuntime

SEARCH_WHOLE_INDEX: tuple[str, ...] = ()


def with_root_folders(
    concept_filter: ConceptFilter | None, root_folders: tuple[str, ...]
) -> ConceptFilter | None:
    """The route replaces the folders of the user's filter only when it chose some."""
    if not root_folders:
        return concept_filter
    if concept_filter is None:
        return ConceptFilter(root_folders=root_folders)
    return concept_filter.model_copy(update={"root_folders": root_folders})


class EnrichedRetriever(Retriever):
    """Enriches the question, searches every query of the plan in its folders, then fuses."""

    name = RetrieverName.ENRICHED

    def __init__(
        self,
        *,
        enrichment: QueryEnrichmentChain,
        base_retriever: Retriever,
        rank_fusion: RankFusion,
        available_root_folders: tuple[str, ...] = (),
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._enrichment = enrichment
        self._base_retriever = base_retriever
        self._rank_fusion = rank_fusion
        self._available_root_folders = available_root_folders

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        outcome = self._enrichment.run(
            question=request.query, available_root_folders=self._available_root_folders
        )
        search_queries = outcome.plan.search_queries
        results = self._search_all(request, search_queries, outcome.plan.root_folders)
        is_route_widened = bool(outcome.plan.root_folders) and not any(
            result.chunks for result in results
        )
        if is_route_widened:
            results = self._search_all(request, search_queries, SEARCH_WHOLE_INDEX)
        details = EnrichmentDetails(
            outcome=outcome,
            base_retriever=self._base_retriever.name,
            route_widened=is_route_widened,
        )
        if len(results) == 1:
            only_result = results[0]
            single_search_details = details.model_copy(update={"base": only_result.details})
            return Ranking(
                candidates=only_result.candidates,
                details=single_search_details,
                usage=only_result.usage,
            )
        with measure_latency("candidate_ranking"):
            fusion = self._rank_fusion.fuse(
                FusionRequest(ranked_lists=tuple(result.chunks for result in results))
            )
        fused_details = details.model_copy(
            update={
                "fusion": FusionDetails(
                    method=self._rank_fusion.name,
                    smoothing_constant=self._rank_fusion.smoothing_constant,
                    ranked_lists=ranked_lists_of(results, search_queries),
                )
            }
        )
        return Ranking(candidates=fusion.chunks, details=fused_details, usage=total_usage(results))

    def _search_all(
        self,
        request: RetrievalRequest,
        search_queries: Sequence[str],
        root_folders: tuple[str, ...],
    ) -> list[RetrievalResult]:
        concept_filter = with_root_folders(request.concept_filter, root_folders)
        searches = [
            partial(
                self._base_retriever.retrieve,
                request.model_copy(
                    update={"query": search_query, "concept_filter": concept_filter}
                ),
            )
            for search_query in search_queries
        ]
        return fan_out(searches)
