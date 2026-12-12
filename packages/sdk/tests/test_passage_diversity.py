from ragson_sdk.chunks.building import chunk_identity
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.selection.diversity import marginal_relevance_order

EAST, NORTH = (1.0, 0.0), (0.0, 1.0)


def passage(chunk_id: str, score: float) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="docs",
        concept_path=f"{chunk_id}.md",
        ordinal=0,
        text=chunk_id,
        content_hash=chunk_id,
        score=score,
    )


def order(
    scored: dict[str, tuple[float, EmbeddingVector | None]], *, diversity: float
) -> list[str]:
    passages = [passage(chunk_id, score) for chunk_id, (score, _) in scored.items()]
    vectors = {
        chunk_identity(item): vector
        for item, (_, vector) in zip(passages, scored.values(), strict=True)
        if vector is not None
    }
    return [item.chunk_id for item in marginal_relevance_order(passages, vectors, diversity)]


def test_a_copy_of_the_best_passage_goes_after_a_different_one():
    scored = {"best": (0.9, EAST), "copy": (0.88, EAST), "different": (0.7, NORTH)}

    assert order(scored, diversity=0.5) == ["best", "different", "copy"]


def test_a_low_diversity_keeps_a_clear_difference_of_relevance():
    scored = {"best": (0.9, EAST), "close": (0.89, (0.8, 0.6)), "poor": (0.1, NORTH)}

    assert order(scored, diversity=0.1) == ["best", "close", "poor"]


def test_equal_scores_keep_the_input_order_and_only_similarity_moves_a_passage():
    scored = {"a": (0.5, EAST), "b": (0.5, EAST), "c": (0.5, NORTH), "d": (0.5, None)}

    assert order(scored, diversity=0.3) == ["a", "c", "d", "b"]
    assert order(dict.fromkeys("abc", (0.5, None)), diversity=1.0) == ["a", "b", "c"]
