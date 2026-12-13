import pytest
from hypothesis import given
from hypothesis import strategies as st
from pydantic import ValidationError

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.chunkers.parent_child import ParentChildChunker
from ragson_sdk.chunking.chunkers.sentence_window import SentenceWindowChunker
from ragson_sdk.chunking.schemas import (
    MAXIMUM_CHUNK_SIZE_CHARACTERS,
    ChunkingRequest,
    ParentChildChunking,
    SentenceWindowChunking,
)
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.vector_stores.records import chunk_from_record, chunk_to_record

SMALL_FAMILIES = ParentChildChunking(parent_chunk_characters=500, child_chunk_characters=100)


def make_concept(body: str) -> ConceptDoc:
    return ConceptDoc(
        path="concepts/test.md",
        concept_type="concept",
        title="Test",
        body=body,
        content_hash="hash",
    )


async def chunk_body(chunker: Chunker, body: str) -> tuple[Chunk, ...]:
    return (
        await chunker.chunk(ChunkingRequest(knowledge_base_id="kb", concept=make_concept(body)))
    ).chunks


def parent_text_of(chunk: Chunk) -> str:
    assert chunk.parent is not None
    return chunk.parent.text


@given(
    st.lists(st.text(alphabet="abc é.\n ", min_size=1, max_size=300), min_size=1, max_size=8).map(
        "\n\n".join
    )
)
async def test_every_child_is_inside_the_parent_that_covers_its_ordinal(body):
    chunks = await chunk_body(ParentChildChunker(config=SMALL_FAMILIES), body)

    for chunk in chunks:
        assert chunk.parent is not None
        assert chunk.text in chunk.parent.text
        assert len(chunk.parent.text) <= SMALL_FAMILIES.parent_chunk_characters
        assert chunk.parent.first_ordinal <= chunk.ordinal <= chunk.parent.last_ordinal
    covered = {
        ordinal
        for chunk in chunks
        if chunk.parent is not None
        for ordinal in range(chunk.parent.first_ordinal, chunk.parent.last_ordinal + 1)
    }
    assert covered == set(range(len(chunks)))


def test_a_child_must_be_smaller_than_its_parent():
    with pytest.raises(ValidationError, match="must be smaller than parent_chunk_characters"):
        ParentChildChunking(parent_chunk_characters=1000, child_chunk_characters=1000)


async def test_each_sentence_reads_its_neighbours_and_the_ends_have_a_shorter_window():
    chunks = await chunk_body(
        SentenceWindowChunker(config=SentenceWindowChunking(window_sentences=1)),
        "One. Two. Three. Four.",
    )

    assert [chunk.text for chunk in chunks] == ["One.", "Two.", "Three.", "Four."]
    assert [parent_text_of(chunk) for chunk in chunks] == [
        "One. Two.",
        "One. Two. Three.",
        "Two. Three. Four.",
        "Three. Four.",
    ]


async def test_a_window_shrinks_to_what_a_store_can_keep():
    long_sentence = f"{'a' * (MAXIMUM_CHUNK_SIZE_CHARACTERS - 10)}."
    oversized_sentence = f"{'b' * MAXIMUM_CHUNK_SIZE_CHARACTERS}."
    chunks = await chunk_body(
        SentenceWindowChunker(config=SentenceWindowChunking()),
        f"{long_sentence} Short sentence here. {oversized_sentence}",
    )

    assert parent_text_of(chunks[0]) == long_sentence
    assert chunks[2].parent is None


async def test_a_neighbour_edit_changes_the_hash_and_the_breadcrumb_starts_the_parent():
    chunker = SentenceWindowChunker(config=SentenceWindowChunking(window_sentences=1))
    before = await chunk_body(chunker, "One. Two. Three.")
    after = await chunk_body(chunker, "One. Two. Changed.")
    with_breadcrumb = (
        await chunker.chunk(
            ChunkingRequest(
                knowledge_base_id="kb", concept=make_concept("One. Two."), include_breadcrumb=True
            )
        )
    ).chunks[0]

    assert before[0].content_hash == after[0].content_hash
    assert before[1].text == after[1].text
    assert before[1].content_hash != after[1].content_hash
    assert with_breadcrumb.breadcrumb is not None
    assert parent_text_of(with_breadcrumb).startswith(with_breadcrumb.breadcrumb)


async def test_a_record_keeps_the_parent_and_an_old_record_reads_without_one():
    chunk = (await chunk_body(ParentChildChunker(config=SMALL_FAMILIES), "One paragraph."))[0]
    without_parent = chunk.model_copy(update={"parent": None})

    assert chunk_from_record(chunk_to_record(chunk)) == chunk
    assert chunk_from_record(chunk_to_record(without_parent)).parent is None
