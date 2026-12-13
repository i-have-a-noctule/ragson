import asyncio
import time
from typing import override

import pytest

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from ragson_sdk.fusion.schemas import RankFusionConfig
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.errors import RetrieverWeightCountError
from ragson_sdk.retrieval.retrievers.hybrid import HybridRetriever
from ragson_sdk.retrieval.schemas import (
    FusionDetails,
    HybridRetrievalConfig,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)

REQUEST = RetrievalRequest(query="hybrid search", knowledge_base_ids=("demo_bundle",), top_k=2)


def make_chunk(chunk_id: str) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo_bundle",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text="text",
        content_hash=chunk_id,
        score=0.5,
    )


class FixedVectorRetriever(Retriever):
    name = RetrieverName.VECTOR

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        return Ranking(candidates=(make_chunk("vector_hit"),))


class FixedBM25Retriever(Retriever):
    name = RetrieverName.BM25

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        return Ranking(candidates=(make_chunk("bm25_hit"),))


def hybrid_retriever(retriever_weights: tuple[float, ...] | None) -> HybridRetriever:
    return HybridRetriever(
        retrievers=(FixedVectorRetriever(), FixedBM25Retriever()),
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        config=HybridRetrievalConfig(retriever_weights=retriever_weights),
    )


@pytest.mark.parametrize(
    ("retriever_weights", "expected_order"),
    [((2.0, 1.0), ["vector_hit", "bm25_hit"]), ((1.0, 2.0), ["bm25_hit", "vector_hit"])],
)
async def test_the_heavier_retriever_wins_a_tie_of_ranks(retriever_weights, expected_order):
    result = await hybrid_retriever(retriever_weights).retrieve(REQUEST)

    assert [chunk.chunk_id for chunk in result.chunks] == expected_order


async def test_each_ranked_list_records_the_weight_of_its_retriever():
    details = (await hybrid_retriever((2.0, 1.0)).retrieve(REQUEST)).details
    unweighted_details = (await hybrid_retriever(None).retrieve(REQUEST)).details

    assert isinstance(details, FusionDetails)
    assert {ranked_list.label: ranked_list.weight for ranked_list in details.ranked_lists} == {
        "vector": 2.0,
        "bm25": 1.0,
    }
    assert isinstance(unweighted_details, FusionDetails)
    assert all(ranked_list.weight is None for ranked_list in unweighted_details.ranked_lists)


def test_a_hybrid_retriever_refuses_a_weight_count_unlike_its_retrievers():
    with pytest.raises(RetrieverWeightCountError):
        hybrid_retriever((1.0,))


class SlowVectorRetriever(FixedVectorRetriever):
    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        await asyncio.sleep(0.1)
        return await super()._retrieve(request)


class SlowBM25Retriever(FixedBM25Retriever):
    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        await asyncio.sleep(0.1)
        return await super()._retrieve(request)


async def test_the_retrievers_search_at_the_same_time():
    retriever = HybridRetriever(
        retrievers=(SlowVectorRetriever(), SlowBM25Retriever()),
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        config=HybridRetrievalConfig(),
    )
    started = time.perf_counter()

    result = await retriever.retrieve(REQUEST)

    assert time.perf_counter() - started < 0.18
    assert [ranked.label for ranked in result.details.ranked_lists] == ["vector", "bm25"]
