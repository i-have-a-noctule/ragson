"""How several ranked lists become one.

Catches:
- a result that depends on which search ended first
- a passage that a fusion loses or shows twice
- a weight of 0 that still changes the result
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from ragson_sdk.fusion.fusers.relative_score import RelativeScoreFusion
from ragson_sdk.fusion.schemas import FusionRequest, RankFusionConfig

FUSERS = [
    pytest.param(ReciprocalRankFusion(config=RankFusionConfig()), id="reciprocal_rank"),
    pytest.param(RelativeScoreFusion(config=RankFusionConfig()), id="relative_score"),
]


def passage(chunk_id: str, score: float) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="shop",
        concept_path=f"{chunk_id}.md",
        ordinal=0,
        text=chunk_id,
        content_hash=chunk_id,
        score=score,
    )


@st.composite
def ranked_list(draw: st.DrawFn) -> tuple[RetrievedChunk, ...]:
    chunk_ids = draw(st.lists(st.sampled_from("abcdef"), unique=True, max_size=6))
    scores = sorted((draw(st.integers(0, 100)) / 100 for _ in chunk_ids), reverse=True)
    return tuple(map(passage, chunk_ids, scores))


ranked_lists = st.lists(ranked_list(), min_size=1, max_size=4)


def scores_of(fuser: RankFusion, request: FusionRequest) -> dict[str, float]:
    return {chunk.chunk_id: round(chunk.score, 9) for chunk in fuser.fuse(request).chunks}


@pytest.mark.parametrize("fuser", FUSERS)
@given(lists=ranked_lists, data=st.data())
def test_the_order_of_the_searches_changes_no_score(
    fuser: RankFusion, lists: list[tuple[RetrievedChunk, ...]], data: st.DataObject
):
    shuffled = data.draw(st.permutations(lists))

    assert scores_of(fuser, FusionRequest(ranked_lists=tuple(shuffled))) == scores_of(
        fuser, FusionRequest(ranked_lists=tuple(lists))
    )


@pytest.mark.parametrize("fuser", FUSERS)
@given(lists=ranked_lists)
def test_each_found_passage_shows_once_with_the_best_first(
    fuser: RankFusion, lists: list[tuple[RetrievedChunk, ...]]
):
    chunks = fuser.fuse(FusionRequest(ranked_lists=tuple(lists))).chunks

    found = {chunk.chunk_id for ranked in lists for chunk in ranked}
    assert sorted(chunk.chunk_id for chunk in chunks) == sorted(found)
    assert [chunk.score for chunk in chunks] == sorted(
        (chunk.score for chunk in chunks), reverse=True
    )


@pytest.mark.parametrize("fuser", FUSERS)
@given(kept=ranked_list(), ignored=ranked_list())
def test_a_search_with_no_weight_changes_nothing(
    fuser: RankFusion, kept: tuple[RetrievedChunk, ...], ignored: tuple[RetrievedChunk, ...]
):
    weighted = FusionRequest(ranked_lists=(kept, ignored), weights=(1.0, 0.0))

    assert scores_of(fuser, weighted) == scores_of(fuser, FusionRequest(ranked_lists=(kept,)))


def test_a_passage_that_two_searches_find_beats_the_first_of_one_search():
    fuser = ReciprocalRankFusion(config=RankFusionConfig(smoothing_constant=60))
    keyword = (passage("exact", 1.0), passage("shared", 0.4))
    vector = (passage("similar", 0.9), passage("shared", 0.8))

    chunks = fuser.fuse(FusionRequest(ranked_lists=(keyword, vector))).chunks

    # 2/62 against 1/61, each divided by the best possible 2/61.
    assert [(chunk.chunk_id, round(chunk.score, 4)) for chunk in chunks] == [
        ("shared", 0.9839),
        ("exact", 0.5),
        ("similar", 0.5),
    ]


def test_relative_scores_keep_the_distance_between_two_passages():
    fuser = RelativeScoreFusion(config=RankFusionConfig())
    keyword = (passage("a", 1.0), passage("b", 0.75), passage("c", 0.5))
    vector = (passage("b", 0.9), passage("a", 0.8), passage("c", 0.4))

    chunks = fuser.fuse(FusionRequest(ranked_lists=(keyword, vector), weights=(1, 3))).chunks

    # a: (1 * 1 + 3 * 0.8) / 4, b: (1 * 0.5 + 3 * 1) / 4.
    assert [(chunk.chunk_id, round(chunk.score, 4)) for chunk in chunks] == [
        ("b", 0.875),
        ("a", 0.85),
        ("c", 0.0),
    ]
