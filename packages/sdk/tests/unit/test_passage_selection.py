"""What the model reads after the ranking: parents and diversity.

Catches:
- the same text twice in the prompt, which pays for tokens and hides another passage
- a passage that disappears when the user turns diversity on
- a parent that takes the place of a worse match
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.chunks.building import ChunkIdentity
from ragson_sdk.chunks.schemas import ParentPassage, RetrievedChunk
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.selection.diversity import marginal_relevance_order
from ragson_sdk.selection.parent_expansion import with_parent_text


def passage(
    ordinal: int, *, score: float = 0.5, parent: ParentPassage | None = None, path: str = "a.md"
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"{path}::{ordinal}",
        knowledge_base_id="shop",
        concept_path=path,
        ordinal=ordinal,
        text=f"child {ordinal}",
        content_hash="1",
        parent=parent,
        score=score,
    )


FIRST_PARENT = ParentPassage(text="first parent", first_ordinal=0, last_ordinal=2)
SECOND_PARENT = ParentPassage(text="second parent", first_ordinal=3, last_ordinal=5)
unit_vectors = st.sampled_from([(1.0, 0.0), (0.0, 1.0), (0.6, 0.8)])


@st.composite
def pools(
    draw: st.DrawFn,
) -> tuple[list[RetrievedChunk], dict[ChunkIdentity, EmbeddingVector]]:
    count = draw(st.integers(0, 8))
    passages = [passage(ordinal, score=draw(st.integers(0, 10)) / 10) for ordinal in range(count)]
    known = draw(st.sets(st.integers(0, 8)))
    vectors = {
        ("shop", f"a.md::{ordinal}"): draw(unit_vectors)
        for ordinal in range(count)
        if ordinal in known
    }
    return passages, vectors


def test_two_matches_of_one_parent_become_one_passage_at_the_best_rank():
    expansion = with_parent_text(
        [
            passage(4, parent=SECOND_PARENT),
            passage(1, parent=FIRST_PARENT),
            passage(3, parent=SECOND_PARENT),
        ]
    )

    assert [chunk.text for chunk in expansion.passages] == ["second parent", "first parent"]
    assert [chunk.signals.matched_text for chunk in expansion.passages] == ["child 4", "child 1"]
    assert [chunk.ordinal for chunk in expansion.same_parent] == [3]


def test_the_same_position_in_another_document_is_another_parent():
    expansion = with_parent_text(
        [passage(1, parent=FIRST_PARENT), passage(1, parent=FIRST_PARENT, path="b.md")]
    )

    assert [chunk.concept_path for chunk in expansion.passages] == ["a.md", "b.md"]


@given(pool=pools(), diversity=st.integers(0, 10))
def test_diversity_keeps_every_passage(
    pool: tuple[list[RetrievedChunk], dict[ChunkIdentity, EmbeddingVector]], diversity: int
):
    passages, vectors = pool

    ordered = marginal_relevance_order(passages, vectors, diversity / 10) if passages else ()

    assert sorted(chunk.ordinal for chunk in ordered) == [chunk.ordinal for chunk in passages]


@pytest.mark.parametrize(("diversity", "order"), [(0.5, [0, 2, 1]), (0.2, [0, 1, 2])])
def test_only_enough_diversity_puts_a_new_topic_before_a_repeated_one(
    diversity: float, order: list[int]
):
    # Real scores are close together, so their place in the range decides, not their size.
    passages = [passage(0, score=0.62), passage(1, score=0.61), passage(2, score=0.6)]
    vectors: dict[ChunkIdentity, EmbeddingVector] = {
        ("shop", "a.md::0"): (1.0, 0.0),
        ("shop", "a.md::1"): (1.0, 0.0),
        ("shop", "a.md::2"): (0.0, 1.0),
    }

    ordered = marginal_relevance_order(passages, vectors, diversity)

    assert [chunk.ordinal for chunk in ordered] == order


def test_no_diversity_keeps_the_ranking():
    passages = [passage(0, score=1.0), passage(1, score=0.9), passage(2, score=0.5)]
    vectors: dict[ChunkIdentity, EmbeddingVector] = {
        ("shop", "a.md::0"): (1.0, 0.0),
        ("shop", "a.md::1"): (1.0, 0.0),
    }

    ordered = marginal_relevance_order(passages, vectors, 0.0)

    assert [chunk.ordinal for chunk in ordered] == [0, 1, 2]
