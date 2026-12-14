from typing import override

import pytest

from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from ragson_sdk.fusion.schemas import RankFusionConfig
from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.enrichers.decomposition import DecompositionEnricher
from ragson_sdk.query_enrichment.enrichers.routing import RootFolderRouter, folder_key
from ragson_sdk.query_enrichment.schemas import DecompositionSettings, RoutingSettings
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.errors import ConceptFilterUnsupportedError, RouteOutsideFilterError
from ragson_sdk.retrieval.retrievers.enriched import EnrichedRetriever, with_root_folders
from ragson_sdk.retrieval.schemas import (
    EnrichmentDetails,
    FusionDetails,
    RankedList,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.testing.decisions import FakeDecisionModel
from ragson_sdk.testing.language_models import FAKE_USAGE, ScriptedLanguageModel
from ragson_sdk.tracing.noop import NoopTracingRuntime

QUESTION = "Who approves travel and how fast are expenses refunded?"
REQUEST = RetrievalRequest(query=QUESTION, knowledge_base_ids=("demo",), top_k=3)
FOLDERS = ("policies", "sales")


def make_chunk(chunk_id: str, root_folder: str = "policies") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo",
        concept_path=f"{root_folder}/{chunk_id}.md",
        ordinal=0,
        text="text",
        content_hash=chunk_id,
        score=0.5,
    )


class RecordingRetriever(Retriever):
    """Returns one chunk named after the query, and nothing inside a routed folder search."""

    name = RetrieverName.VECTOR

    def __init__(self, *, empty_when_routed: bool = False, refuses_routes: bool = False) -> None:
        super().__init__()
        self.requests: list[RetrievalRequest] = []
        self._empty_when_routed = empty_when_routed
        self._refuses_routes = refuses_routes

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        self.requests.append(request)
        is_routed = request.concept_filter is not None and bool(request.concept_filter.root_folders)
        if is_routed and self._refuses_routes:
            raise ConceptFilterUnsupportedError(collection="indexed_before_root_folders")
        if is_routed and self._empty_when_routed:
            return Ranking(candidates=(), usage=FAKE_USAGE)
        return Ranking(candidates=(make_chunk(request.query.replace(" ", "_")),))


def decomposing_retriever(base: Retriever) -> EnrichedRetriever:
    chain = QueryEnrichmentChain(
        enrichers=[
            DecompositionEnricher(
                language_model=ScriptedLanguageModel(['["who approves travel", "refund time"]']),
                settings=DecompositionSettings(),
            )
        ]
    )
    return EnrichedRetriever(
        enrichment=chain,
        base_retriever=base,
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
    )


def routing_retriever(base: Retriever) -> EnrichedRetriever:
    router = RootFolderRouter(
        decision_model=FakeDecisionModel(probabilities={folder_key(1): 0.9, folder_key(2): 0.1}),
        settings=RoutingSettings(),
    )
    return EnrichedRetriever(
        enrichment=QueryEnrichmentChain(enrichers=[router]),
        base_retriever=base,
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        available_root_folders=FOLDERS,
    )


async def test_each_search_query_is_searched_and_the_lists_are_fused():
    base = RecordingRetriever()

    result = await decomposing_retriever(base).retrieve(REQUEST)

    assert [request.query for request in base.requests] == ["who approves travel", "refund time"]
    assert {chunk.chunk_id for chunk in result.chunks} == {"who_approves_travel", "refund_time"}
    assert isinstance(result.details, EnrichmentDetails)
    assert result.details.fusion is not None
    assert len(result.details.fusion.ranked_lists) == 2


async def test_the_route_filters_every_search_by_folder():
    base = RecordingRetriever()

    result = await routing_retriever(base).retrieve(REQUEST)

    assert [request.concept_filter for request in base.requests] == [
        ConceptFilter(root_folders=("policies",))
    ]
    assert isinstance(result.details, EnrichmentDetails)
    assert not result.details.route_widened


async def test_an_empty_routed_search_searches_the_whole_index_once():
    base = RecordingRetriever(empty_when_routed=True)

    result = await routing_retriever(base).retrieve(REQUEST)

    assert [request.concept_filter for request in base.requests] == [
        ConceptFilter(root_folders=("policies",)),
        None,
    ]
    assert result.chunks
    assert isinstance(result.details, EnrichmentDetails)
    assert result.details.route_widened
    assert result.usage == FAKE_USAGE


async def test_an_index_built_before_root_folders_fails_the_routed_run():
    with pytest.raises(ConceptFilterUnsupportedError):
        await routing_retriever(RecordingRetriever(refuses_routes=True)).retrieve(REQUEST)


async def test_the_router_chooses_only_among_the_folders_of_the_user_filter():
    decision_model = FakeDecisionModel(probabilities={folder_key(1): 0.9})
    retriever = EnrichedRetriever(
        enrichment=QueryEnrichmentChain(
            enrichers=[RootFolderRouter(decision_model=decision_model, settings=RoutingSettings())]
        ),
        base_retriever=RecordingRetriever(),
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        available_root_folders=FOLDERS,
    )
    user_filter = ConceptFilter(root_folders=("sales",))

    result = await retriever.retrieve(REQUEST.model_copy(update={"concept_filter": user_filter}))

    (decision_request,) = decision_model.requests
    assert decision_request.context["folder_1"] == "sales"
    assert "policies" not in decision_request.context.values()
    assert isinstance(result.details, EnrichmentDetails)
    assert result.details.outcome.plan.root_folders == ("sales",)


async def test_the_run_records_the_enrichment_then_each_search_then_the_fusion():
    result = await decomposing_retriever(RecordingRetriever()).retrieve(REQUEST)
    run = StrategyRun(tracing=NoopTracingRuntime())

    run.record_retrieval(result)

    assert [step.step for step in run.steps] == [
        "enrich.decomposition",
        "retrieve.vector:0",
        "retrieve.vector:1",
        "fuse.reciprocal_rank_fusion",
    ]
    assert run.token_usage.model_calls == 1
    assert run.token_usage.prompt_tokens == FAKE_USAGE.prompt_tokens
    assert run.enrichment is not None
    assert run.enrichment.search_queries == ("who approves travel", "refund time")


class FusingRetriever(Retriever):
    """A hybrid base: each search fuses a vector list and a BM25 list of its own."""

    name = RetrieverName.HYBRID

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        found = (make_chunk(request.query.replace(" ", "_")),)
        return Ranking(
            candidates=found,
            details=FusionDetails(
                ranked_lists=(
                    RankedList(label="vector", top_k=3, chunks=found, latency_ms=1.0),
                    RankedList(label="bm25", top_k=3, chunks=found, latency_ms=1.0),
                ),
                latency_ms=0.5,
            ),
        )


async def test_the_run_records_the_lists_of_each_query_before_the_outer_fusion():
    result = await decomposing_retriever(FusingRetriever()).retrieve(REQUEST)
    run = StrategyRun(tracing=NoopTracingRuntime())

    run.record_retrieval(result)

    assert [step.step for step in run.steps] == [
        "enrich.decomposition",
        "retrieve.vector:0",
        "retrieve.bm25:0",
        "retrieve.hybrid:0",
        "retrieve.vector:1",
        "retrieve.bm25:1",
        "retrieve.hybrid:1",
        "fuse.reciprocal_rank_fusion",
    ]
    assert run.steps[1].detail["query"] == "who approves travel"


def test_the_route_narrows_the_user_filter_and_never_leaves_it():
    user_filter = ConceptFilter(statuses=("stable",), root_folders=("sales", "policies"))

    assert with_root_folders(user_filter, ()) == user_filter
    assert with_root_folders(None, ("policies",)) == ConceptFilter(root_folders=("policies",))
    assert with_root_folders(user_filter, ("policies",)) == ConceptFilter(
        statuses=("stable",), root_folders=("policies",)
    )
    with pytest.raises(RouteOutsideFilterError):
        with_root_folders(user_filter, ("policies", "finance"))
