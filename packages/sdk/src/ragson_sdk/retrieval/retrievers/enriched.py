from collections.abc import Sequence
from functools import partial
from time import perf_counter
from typing import override

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.core.fan_out import fan_out
from ragson_sdk.core.latency import elapsed_milliseconds_since, record_latency
from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.schemas import FusionRequest
from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.schemas import QueryPlan
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.errors import RouteOutsideFilterError
from ragson_sdk.retrieval.retrievers.hybrid import ranked_lists_of, total_usage
from ragson_sdk.retrieval.schemas import (
    EnrichmentDetails,
    EntityGraphDetails,
    FusionDetails,
    GraphExpansionDetails,
    Ranking,
    RetrievalRequest,
    RetrievalResult,
    RetrieverName,
    SearchDetails,
)
from ragson_sdk.tracing.base import TracingRuntime

SEARCH_WHOLE_INDEX: tuple[str, ...] = ()


def _search_base(result: RetrievalResult) -> SearchDetails | None:
    match result.details:
        case FusionDetails() | GraphExpansionDetails() | EntityGraphDetails():
            return result.details
        case _:
            return None


def routable_folders(
    available_root_folders: tuple[str, ...], concept_filter: ConceptFilter | None
) -> tuple[str, ...]:
    """The folders the router may choose: those the user's filter keeps."""
    allowed_folders = concept_filter.root_folders if concept_filter else ()
    if not allowed_folders:
        return available_root_folders
    return tuple(folder for folder in available_root_folders if folder in allowed_folders)


def with_root_folders(
    concept_filter: ConceptFilter | None, root_folders: tuple[str, ...]
) -> ConceptFilter | None:
    """The routed folders narrow the user's filter, and a route never leaves it."""
    if not root_folders:
        return concept_filter
    allowed_folders = concept_filter.root_folders if concept_filter else ()
    outside_folders = tuple(
        folder for folder in root_folders if allowed_folders and folder not in allowed_folders
    )
    if outside_folders:
        raise RouteOutsideFilterError(root_folders=outside_folders)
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
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        outcome = await self._enrichment.run(
            question=request.query,
            available_root_folders=routable_folders(
                self._available_root_folders, request.concept_filter
            ),
        )
        search_queries = outcome.plan.search_queries
        results, discarded_results, is_route_widened = await self._search_in_route(
            request, outcome.plan
        )
        searched_usage = total_usage([*results, *discarded_results])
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
                usage=searched_usage,
            )
        fusion_started = perf_counter()
        fusion = self._rank_fusion.fuse(
            FusionRequest(ranked_lists=tuple(result.chunks for result in results))
        )
        fusion_latency_ms = elapsed_milliseconds_since(fusion_started)
        record_latency("candidate_ranking", fusion_latency_ms)
        fused_details = details.model_copy(
            update={
                "fusion": FusionDetails(
                    method=self._rank_fusion.name,
                    smoothing_constant=self._rank_fusion.smoothing_constant,
                    ranked_lists=ranked_lists_of(results, search_queries),
                    latency_ms=fusion_latency_ms,
                ),
                "query_bases": tuple(map(_search_base, results)),
            }
        )
        return Ranking(candidates=fusion.chunks, details=fused_details, usage=searched_usage)

    async def _search_in_route(
        self, request: RetrievalRequest, plan: QueryPlan
    ) -> tuple[list[RetrievalResult], list[RetrievalResult], bool]:
        """The searches kept, the routed ones thrown away, and whether the route widened."""
        if not plan.root_folders:
            whole_index_results = await self._search_all(
                request, plan.search_queries, SEARCH_WHOLE_INDEX
            )
            return whole_index_results, [], False
        routed_results = await self._search_all(request, plan.search_queries, plan.root_folders)
        if any(result.chunks for result in routed_results):
            return routed_results, [], False
        whole_index_results = await self._search_all(
            request, plan.search_queries, SEARCH_WHOLE_INDEX
        )
        return whole_index_results, routed_results, True

    async def _search_all(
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
        return await fan_out(searches)
