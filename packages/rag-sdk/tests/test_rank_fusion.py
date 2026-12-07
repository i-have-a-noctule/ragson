from itertools import pairwise

import pytest
from hypothesis import given
from hypothesis import strategies as st

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from rag_sdk.fusion.schemas import FusionRequest, RankFusionConfig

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
