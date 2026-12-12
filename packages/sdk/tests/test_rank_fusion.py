from itertools import pairwise

import pytest
from hypothesis import given
from hypothesis import strategies as st
from pydantic import ValidationError

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from ragson_sdk.fusion.fusers.relative_score import RelativeScoreFusion
from ragson_sdk.fusion.schemas import FusionRequest, RankFusionConfig, RankFusionName

SMOOTHING_CONSTANT = 60
RECIPROCAL_RANK_FUSION = ReciprocalRankFusion(
    config=RankFusionConfig(smoothing_constant=SMOOTHING_CONSTANT)
)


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


def fused_by_reciprocal_rank(
    ranked_lists: list[list[RetrievedChunk]],
) -> tuple[RetrievedChunk, ...]:
    request = FusionRequest(ranked_lists=tuple(tuple(ranked) for ranked in ranked_lists))
    return RECIPROCAL_RANK_FUSION.fuse(request).chunks


def test_rank_fusion_accumulates_scores_and_orders_deterministically():
    shared = make_chunk("shared")
    only_vector = make_chunk("only_vector")
    only_bm25 = make_chunk("only_bm25")

    fused = fused_by_reciprocal_rank([[shared, only_vector], [only_bm25, shared]])

    # Fused scores are normalized by the best possible fused score (rank 1 in every list).
    maximum_fused_score = 2 / (SMOOTHING_CONSTANT + 1)
    scores = {chunk.chunk_id: chunk.score for chunk in fused}
    assert scores["shared"] == pytest.approx(
        (1 / (SMOOTHING_CONSTANT + 1) + 1 / (SMOOTHING_CONSTANT + 2)) / maximum_fused_score
    )
    assert scores["only_vector"] == pytest.approx(
        1 / (SMOOTHING_CONSTANT + 2) / maximum_fused_score
    )
    assert scores["only_bm25"] == pytest.approx(1 / (SMOOTHING_CONSTANT + 1) / maximum_fused_score)
    # A chunk present in more lists outranks one present in a single list.
    assert fused[0].chunk_id == "shared"
    # Equal fused scores are tie-broken by chunk id for deterministic output.
    tied = fused_by_reciprocal_rank([[make_chunk("a")], [make_chunk("b")]])
    assert [chunk.chunk_id for chunk in tied] == ["a", "b"]
    assert fused_by_reciprocal_rank([]) == ()
    assert fused_by_reciprocal_rank([[]]) == ()


@given(
    ranked_lists=st.lists(
        st.lists(st.integers(min_value=0, max_value=99), unique=True, max_size=6),
        max_size=4,
    )
)
def test_rank_fusion_output_preserves_ids_sorted_descending(ranked_lists):
    lists = [
        [make_chunk(f"chunk_{value}") for value in ranked_list] for ranked_list in ranked_lists
    ]

    fused = fused_by_reciprocal_rank(lists)

    unique_ids = {f"chunk_{value}" for ranked_list in ranked_lists for value in ranked_list}
    assert {chunk.chunk_id for chunk in fused} == unique_ids
    assert all(0.0 <= chunk.score <= 1.0 for chunk in fused)
    for earlier, later in pairwise(fused):
        is_score_tie = earlier.score == later.score
        is_tie_broken_by_id = earlier.chunk_id < later.chunk_id
        assert earlier.score > later.score or (is_score_tie and is_tie_broken_by_id)


@pytest.mark.parametrize("list_count", [5, 10])
def test_a_chunk_first_in_every_list_scores_exactly_one(list_count):
    # Summing 1 / (k + 1) list_count times overshoots list_count / (k + 1) by one ulp.
    fused = fused_by_reciprocal_rank([[make_chunk("top")]] * list_count)

    assert fused[0].score == 1.0


def test_same_chunk_id_in_two_knowledge_bases_stays_two_candidates():
    first = make_chunk("index").model_copy(update={"knowledge_base_id": "first_kb"})
    second = make_chunk("index").model_copy(update={"knowledge_base_id": "second_kb"})

    fused = fused_by_reciprocal_rank([[first, second], [second, first]])

    assert {chunk.knowledge_base_id for chunk in fused} == {"first_kb", "second_kb"}
    assert all(0.0 <= chunk.score <= 1.0 for chunk in fused)


RELATIVE_SCORE_FUSION = RelativeScoreFusion(
    config=RankFusionConfig(method=RankFusionName.RELATIVE_SCORE)
)


def scored_chunk(chunk_id: str, score: float) -> RetrievedChunk:
    return make_chunk(chunk_id).model_copy(update={"score": score})


def test_relative_score_fusion_rewards_the_size_of_a_lead():
    vector_list = (scored_chunk("strong_twice", 0.9), scored_chunk("strong_once", 0.2))
    bm25_list = (
        scored_chunk("strong_once", 0.8),
        scored_chunk("strong_twice", 0.75),
        scored_chunk("weak", 0.1),
    )

    fused = RELATIVE_SCORE_FUSION.fuse(FusionRequest(ranked_lists=(vector_list, bm25_list)))

    scores = {chunk.chunk_id: chunk.score for chunk in fused.chunks}
    assert [chunk.chunk_id for chunk in fused.chunks] == ["strong_twice", "strong_once", "weak"]
    assert scores["strong_twice"] == pytest.approx((1.0 + 0.65 / 0.7) / 2)
    assert scores["strong_once"] == pytest.approx(0.5)
    assert scores["weak"] == 0.0
    reciprocal_rank_scores = {
        chunk.chunk_id: chunk.score
        for chunk in fused_by_reciprocal_rank([list(vector_list), list(bm25_list)])
    }
    assert reciprocal_rank_scores["strong_twice"] == reciprocal_rank_scores["strong_once"]


def test_relative_score_fusion_averages_over_every_list():
    only_in_one_list = scored_chunk("lonely", 0.4)
    in_both_lists = scored_chunk("shared", 0.3)

    fused = RELATIVE_SCORE_FUSION.fuse(
        FusionRequest(ranked_lists=((only_in_one_list, in_both_lists), (in_both_lists,)))
    )

    scores = {chunk.chunk_id: chunk.score for chunk in fused.chunks}
    assert scores["lonely"] == pytest.approx(0.5)
    assert scores["shared"] == pytest.approx(0.5)
    assert RELATIVE_SCORE_FUSION.fuse(FusionRequest(ranked_lists=((),))).chunks == ()


def test_relative_score_fusion_ignores_an_empty_list():
    best_vector_hit = scored_chunk("best", 0.8)

    fused = RELATIVE_SCORE_FUSION.fuse(FusionRequest(ranked_lists=((best_vector_hit,), ())))

    assert fused.chunks[0].score == 1.0


@given(
    weights=st.lists(
        st.floats(min_value=0.05, max_value=10, allow_nan=False), min_size=1, max_size=5
    )
)
def test_a_chunk_first_in_every_weighted_list_scores_exactly_one(weights):
    request = FusionRequest(
        ranked_lists=((make_chunk("top"),),) * len(weights), weights=tuple(weights)
    )

    assert RECIPROCAL_RANK_FUSION.fuse(request).chunks[0].score == 1.0


def test_a_heavier_list_wins_a_tie_of_ranks():
    vector_hit = make_chunk("vector_hit")
    bm25_hit = make_chunk("bm25_hit")
    ranked_lists = ((vector_hit,), (bm25_hit,))

    by_reciprocal_rank = RECIPROCAL_RANK_FUSION.fuse(
        FusionRequest(ranked_lists=ranked_lists, weights=(2.0, 1.0))
    )
    by_relative_score = RELATIVE_SCORE_FUSION.fuse(
        FusionRequest(ranked_lists=ranked_lists, weights=(1.0, 2.0))
    )

    assert [chunk.chunk_id for chunk in by_reciprocal_rank.chunks] == ["vector_hit", "bm25_hit"]
    assert by_reciprocal_rank.chunks[0].score == pytest.approx(2 / 3)
    assert [chunk.chunk_id for chunk in by_relative_score.chunks] == ["bm25_hit", "vector_hit"]
    assert by_relative_score.chunks[0].score == pytest.approx(2 / 3)


def test_equal_weights_keep_the_unweighted_scores():
    vector_list = (scored_chunk("strong_twice", 0.9), scored_chunk("strong_once", 0.2))
    bm25_list = (scored_chunk("strong_once", 0.8), scored_chunk("strong_twice", 0.75))

    for fusion in (RECIPROCAL_RANK_FUSION, RELATIVE_SCORE_FUSION):
        unweighted = fusion.fuse(FusionRequest(ranked_lists=(vector_list, bm25_list)))
        weighted = fusion.fuse(
            FusionRequest(ranked_lists=(vector_list, bm25_list), weights=(3.0, 3.0))
        )
        assert [chunk.score for chunk in weighted.chunks] == pytest.approx(
            [chunk.score for chunk in unweighted.chunks]
        )


def test_relative_score_fusion_returns_nothing_when_only_weightless_lists_have_passages():
    fused = RELATIVE_SCORE_FUSION.fuse(
        FusionRequest(ranked_lists=((scored_chunk("vector_hit", 0.8),), ()), weights=(0.0, 1.0))
    )

    assert fused.chunks == ()


@pytest.mark.parametrize(
    "weights",
    [(1.0,), (1.0, 1.0, 1.0), (0.0, 0.0), (-1.0, 1.0)],
    ids=["too_few", "too_many", "all_zero", "negative"],
)
def test_fusion_request_refuses_weights_that_do_not_fit_its_lists(weights):
    with pytest.raises(ValidationError):
        FusionRequest(ranked_lists=((make_chunk("a"),), (make_chunk("b"),)), weights=weights)


@given(
    weights=st.lists(
        st.floats(min_value=0.05, max_value=10, allow_nan=False), min_size=2, max_size=5
    )
)
def test_a_chunk_best_in_every_weighted_list_scores_exactly_one_by_relative_score(weights):
    ranked_list = (scored_chunk("best", 0.9), scored_chunk("worst", 0.1))
    request = FusionRequest(ranked_lists=(ranked_list,) * len(weights), weights=tuple(weights))

    assert RELATIVE_SCORE_FUSION.fuse(request).chunks[0].score == 1.0


@pytest.mark.parametrize("fusion", [RECIPROCAL_RANK_FUSION, RELATIVE_SCORE_FUSION])
def test_a_list_of_weight_zero_adds_no_passages(fusion):
    vector_list = (scored_chunk("vector_hit", 0.9), scored_chunk("vector_miss", 0.2))
    bm25_list = (scored_chunk("bm25_hit", 0.8),)

    fused = fusion.fuse(FusionRequest(ranked_lists=(vector_list, bm25_list), weights=(0.0, 1.0)))

    assert [chunk.chunk_id for chunk in fused.chunks] == ["bm25_hit"]
    assert fused.chunks[0].score == 1.0


def test_reciprocal_rank_fusion_survives_a_weight_too_small_to_divide_by():
    fused = RECIPROCAL_RANK_FUSION.fuse(
        FusionRequest(ranked_lists=((make_chunk("a"),), (make_chunk("b"),)), weights=(1e-323, 0.0))
    )

    assert all(chunk.score == 0.0 for chunk in fused.chunks)


def test_fusion_request_refuses_an_infinite_weight():
    with pytest.raises(ValidationError):
        FusionRequest(ranked_lists=((make_chunk("a"),),), weights=(float("inf"),))
