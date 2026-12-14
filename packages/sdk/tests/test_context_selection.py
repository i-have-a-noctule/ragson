from ragson_sdk.chunks.schemas import ChunkSignals, RetrievedChunk
from ragson_sdk.selection.schemas import MinimumScoreConfig, SelectionRequest
from ragson_sdk.selection.selectors.judged_relevance import JudgedRelevanceContextSelector
from ragson_sdk.selection.selectors.minimum_score import MinimumScoreContextSelector
from ragson_sdk.strategies.selection_step import select_context


def passage(chunk_id: str, score: float, verdict: str | None = None) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="docs",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text=chunk_id,
        content_hash=chunk_id,
        score=score,
        signals=ChunkSignals(evidence_verdict=verdict),
    )


def minimum_score_selector(minimum_score: float) -> MinimumScoreContextSelector:
    return MinimumScoreContextSelector(config=MinimumScoreConfig(minimum_score=minimum_score))


def test_a_passage_exactly_at_the_minimum_is_kept():
    result = minimum_score_selector(0.5).select(
        SelectionRequest(passages=(passage("at", 0.5), passage("below", 0.49)))
    )

    assert [kept.chunk_id for kept in result.kept] == ["at"]
    assert result.dropped == 1


def test_the_minimum_can_drop_every_passage():
    result = minimum_score_selector(0.95).select(
        SelectionRequest(passages=(passage("a", 0.9), passage("b", 0.2)))
    )

    assert result.kept == ()
    assert result.dropped == 2


async def test_the_chain_filters_in_order_then_cuts_to_top_k():
    passages = (
        passage("irrelevant_but_high", 0.9, "irrelevant"),
        passage("relevant_high", 0.8, "relevant"),
        passage("relevant_low", 0.1, "relevant"),
        passage("unjudged", 0.7),
    )

    selection = await select_context(
        (JudgedRelevanceContextSelector(), minimum_score_selector(0.5)), passages, top_k=1
    )

    assert [selected.chunk_id for selected in selection.passages] == ["relevant_high"]
    assert [(result.selector, result.dropped) for result in selection.results] == [
        ("judged_relevance", 1),
        ("minimum_score", 1),
    ]
