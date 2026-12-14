import pytest

from ragson_sdk.answering.prompts import MAX_ANSWER_PASSAGE_CHARACTERS, prompt_text
from ragson_sdk.chunking.schemas import ChunkingConfig, ParentChildChunking, RecursiveChunking
from ragson_sdk.chunks.schemas import ChunkSignals, ParentPassage, RetrievedChunk
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.selection.parent_expansion import with_parent_text
from ragson_sdk.strategies.schemas import RAGQuery, RAGResult, StrategyParameterSet
from ragson_sdk.testing.language_models import FAKE_USAGE
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle

TOPICS = ("vacation", "salary", "security", "travel", "training", "equipment")
SENTENCES_PER_TOPIC = 12
FAMILIES = ParentChildChunking(parent_chunk_characters=800, child_chunk_characters=100)
TOP_K = 3


def passage(
    ordinal: int,
    *,
    score: float = 1.0,
    covers: tuple[int, int] | None = None,
    path: str = "a.md",
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"{path}::{ordinal}",
        knowledge_base_id="kb",
        concept_path=path,
        ordinal=ordinal,
        text=f"child {ordinal}",
        content_hash=str(ordinal),
        parent=(
            ParentPassage(text=f"parent {covers}", first_ordinal=covers[0], last_ordinal=covers[1])
            if covers
            else None
        ),
        score=score,
    )


def test_children_of_one_parent_give_one_passage_with_the_best_child():
    best, sibling = passage(1, covers=(0, 2)), passage(2, covers=(0, 2))
    other_document = passage(2, covers=(0, 2), path="b.md")
    plain = passage(5)

    expansion = with_parent_text((best, sibling, other_document, plain))

    assert [(kept.chunk_id, kept.text) for kept in expansion.passages] == [
        ("a.md::1", "parent (0, 2)"),
        ("b.md::2", "parent (0, 2)"),
        ("a.md::5", "child 5"),
    ]
    assert [kept.signals.matched_text for kept in expansion.passages] == [
        "child 1",
        "child 2",
        None,
    ]
    assert expansion.same_parent == (sibling,)


def test_only_a_parent_reaches_the_prompt_whole():
    long_text = "x" * (MAX_ANSWER_PASSAGE_CHARACTERS * 2)
    parent = passage(0).model_copy(
        update={"text": long_text, "signals": ChunkSignals(matched_text="x")}
    )

    assert prompt_text(parent) == long_text
    assert len(prompt_text(passage(0).model_copy(update={"text": long_text}))) == (
        MAX_ANSWER_PASSAGE_CHARACTERS
    )


async def harness_with(tmp_path, chunking: ChunkingConfig) -> TestHarness:
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    write_demo_bundle(bundle)
    paragraphs = [
        " ".join(
            f"Rule {number} of the {topic} policy is here." for number in range(SENTENCES_PER_TOPIC)
        )
        for topic in TOPICS
    ]
    (bundle / "concepts/policies.md").write_text(
        "---\ntype: concept\ntitle: Policies\n---\n\n" + "\n\n".join(paragraphs), encoding="utf-8"
    )
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, chunking=chunking)
    )
    return harness


async def ask(harness: TestHarness, strategy: str, **parameters: object) -> RAGResult:
    return await harness.execute(
        RAGQuery(
            query="Rule 3 of the vacation policy",
            strategy=strategy,
            knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
            parameters=StrategyParameterSet.model_validate(
                {strategy: {"top_k": TOP_K, **parameters}}
            ),
        )
    )


@pytest.mark.parametrize("strategy", ["simple", "hybrid_bm25"])
async def test_a_parent_index_gives_top_k_different_parents(tmp_path, strategy):
    result = await ask(await harness_with(tmp_path, FAMILIES), strategy)

    assert len({chunk.text for chunk in result.chunks}) == TOP_K
    assert all(chunk.signals.matched_text in chunk.text for chunk in result.chunks)
    assert all(chunk.parent is None for chunk in result.chunks)
    drops = [drop.reason for stage in result.audit for drop in stage.dropped]
    assert "same_parent" in drops


async def test_an_index_without_parents_still_retrieves_only_top_k(tmp_path):
    result = await ask(await harness_with(tmp_path, RecursiveChunking()), "simple")

    retrieval = next(stage for stage in result.audit if stage.kind == "retrieve")
    assert len(retrieval.passages) == TOP_K
    assert not any(stage.kind == "select" for stage in result.audit)
    assert all(chunk.signals.matched_text is None for chunk in result.chunks)


async def test_two_searches_of_the_answer_model_keep_each_parent_once(tmp_path):
    harness = await harness_with(tmp_path, FAMILIES)
    harness.language_model.tool_script = [
        CompletionResult(
            content="",
            tool_calls=(
                ToolCall(call_id=f"call_{number}", name="search", arguments={"query": search}),
            ),
            usage=FAKE_USAGE,
        )
        for number, search in enumerate(
            ("Rule 3 of the vacation policy", "Rule 9 of the vacation policy")
        )
    ]

    result = await ask(harness, "simple", context_delivery="search_tool")

    assert len(result.chunks) >= TOP_K
    assert len({chunk.text for chunk in result.chunks}) == len(result.chunks)
