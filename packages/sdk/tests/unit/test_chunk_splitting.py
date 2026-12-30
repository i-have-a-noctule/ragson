"""How each chunker cuts a document.

Catches:
- a word of a document that is in no chunk, so no search can find it
- a chunk over its limit, which an embedding model refuses
- a split that never ends
- a parent passage that does not hold the text of its chunk
- a section that shows under the wrong heading
- a sentence whose window misses a neighbor, or has the position of another one
- a row of a long table that is in no chunk, or that loses the names of its columns
- a spreadsheet whose profile gives a wrong count, or reads as plain text
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.chunkers.fixed_size import FixedSizeChunker
from ragson_sdk.chunking.chunkers.markdown_headings import MarkdownHeadingChunker
from ragson_sdk.chunking.chunkers.parent_child import ParentChildChunker
from ragson_sdk.chunking.chunkers.recursive import RecursiveChunker
from ragson_sdk.chunking.chunkers.sentence import SentenceChunker
from ragson_sdk.chunking.chunkers.sentence_window import SentenceWindowChunker
from ragson_sdk.chunking.chunkers.table_profile import TableProfileChunker
from ragson_sdk.chunking.chunkers.table_rows import TableRowsChunker
from ragson_sdk.chunking.chunkers.whole_document import WholeDocumentChunker
from ragson_sdk.chunking.schemas import (
    ChunkingRequest,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SentenceChunking,
    SentenceWindowChunking,
)
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.knowledge.schemas import ConceptDoc

CHUNK_SIZE = 100
PARENT_SIZE = 500

CHUNKERS_THAT_KEEP_EVERY_WORD = [
    pytest.param(WholeDocumentChunker(), id="whole_doc"),
    pytest.param(
        RecursiveChunker(config=RecursiveChunking(chunk_size=CHUNK_SIZE, chunk_overlap=20)),
        id="recursive",
    ),
    pytest.param(
        SentenceChunker(config=SentenceChunking(sentences_per_chunk=2, sentence_overlap=1)),
        id="sentence",
    ),
    pytest.param(
        ParentChildChunker(
            config=ParentChildChunking(
                parent_chunk_characters=PARENT_SIZE, child_chunk_characters=CHUNK_SIZE
            )
        ),
        id="parent_child",
    ),
    pytest.param(
        SentenceWindowChunker(config=SentenceWindowChunking(window_sentences=1)),
        id="sentence_window",
    ),
    pytest.param(
        MarkdownHeadingChunker(config=MarkdownHeadingsChunking(min_section_characters=40)),
        id="markdown_headings",
    ),
]

CHUNKERS_WITH_A_LIMIT = [
    pytest.param(
        FixedSizeChunker(config=FixedSizeChunking(chunk_size=CHUNK_SIZE, chunk_overlap=99)),
        id="fixed_size",
    ),
    pytest.param(
        RecursiveChunker(config=RecursiveChunking(chunk_size=CHUNK_SIZE, chunk_overlap=99)),
        id="recursive",
    ),
    pytest.param(
        ParentChildChunker(
            config=ParentChildChunking(
                parent_chunk_characters=PARENT_SIZE, child_chunk_characters=CHUNK_SIZE
            )
        ),
        id="parent_child",
    ),
]


@st.composite
def documents(draw: st.DrawFn) -> str:
    """Numbered words, so each word is unique, with the breaks that a chunker looks for."""
    breaks = draw(
        st.lists(st.sampled_from([" ", " ", ". ", "\n", "\n\n", ".\n\n# ", "\n### "]), max_size=80)
    )
    return "".join(f"word{number}{end}" for number, end in enumerate(breaks)) + "last"


long_words = st.lists(st.integers(1, 140), max_size=12).map(
    lambda lengths: " ".join("w" * length for length in lengths)
)


def concept_with(body: str) -> ConceptDoc:
    return ConceptDoc(
        path="policy.md", concept_type="document", title="Policy", body=body, content_hash="1"
    )


async def chunks_of(chunker: Chunker, body: str) -> tuple[Chunk, ...]:
    request = ChunkingRequest(knowledge_base_id="shop", concept=concept_with(body))
    return (await chunker.chunk(request)).chunks


def readable_words(chunks: tuple[Chunk, ...]) -> set[str]:
    readable = " ".join(f"{chunk.heading_path or ''} {chunk.text}" for chunk in chunks)
    return set(readable.replace(".", " ").split())


def words_of(body: str) -> set[str]:
    return set(body.replace(".", " ").replace("#", " ").split())


@pytest.mark.parametrize("chunker", CHUNKERS_THAT_KEEP_EVERY_WORD)
@given(body=documents())
async def test_every_word_of_a_document_is_in_a_chunk(chunker: Chunker, body: str):
    chunks = await chunks_of(chunker, body)

    assert words_of(body) <= readable_words(chunks)


@pytest.mark.parametrize("chunker", CHUNKERS_WITH_A_LIMIT)
@given(body=st.text(alphabet="ab. \n", max_size=1500) | long_words)
async def test_no_chunk_is_longer_than_its_limit(chunker: Chunker, body: str):
    chunks = await chunks_of(chunker, body)

    assert max((len(chunk.text) for chunk in chunks), default=0) <= CHUNK_SIZE


@given(body=st.text(alphabet="abc. \n", min_size=1, max_size=600))
async def test_fixed_windows_cover_the_whole_text(body: str):
    chunker = FixedSizeChunker(config=FixedSizeChunking(chunk_size=CHUNK_SIZE, chunk_overlap=0))

    chunks = await chunks_of(chunker, body)

    assert "".join("".join(chunk.text for chunk in chunks).split()) == "".join(body.split())


@given(body=documents())
async def test_the_parent_of_a_chunk_holds_its_text_and_its_position(body: str):
    chunker = ParentChildChunker(
        config=ParentChildChunking(
            parent_chunk_characters=PARENT_SIZE, child_chunk_characters=CHUNK_SIZE
        )
    )

    chunks = await chunks_of(chunker, body)

    assert all(chunk.parent and chunk.text in chunk.parent.text for chunk in chunks)
    assert all(
        chunk.parent and chunk.parent.first_ordinal <= chunk.ordinal <= chunk.parent.last_ordinal
        for chunk in chunks
    )


async def test_two_sections_after_a_skipped_level_are_siblings():
    chunker = MarkdownHeadingChunker(config=MarkdownHeadingsChunking(min_section_characters=0))

    chunks = await chunks_of(
        chunker, "# Shop\nWe sell shoes.\n### Refunds\nFive days.\n### Shipping\nFlat cost."
    )

    assert [chunk.heading_path for chunk in chunks] == ["Shop", "Shop > Refunds", "Shop > Shipping"]


async def test_a_short_section_that_joins_the_previous_one_keeps_its_heading():
    chunker = MarkdownHeadingChunker(config=MarkdownHeadingsChunking(min_section_characters=20))

    chunks = await chunks_of(
        chunker, "# Shop\nWe sell shoes in every city.\n## Refund time\nFive days."
    )

    assert [(chunk.heading_path, chunk.text) for chunk in chunks] == [
        ("Shop", "We sell shoes in every city.\n\n## Refund time\nFive days.")
    ]


async def test_a_heading_with_only_subsections_makes_no_chunk_of_its_own():
    chunker = MarkdownHeadingChunker(config=MarkdownHeadingsChunking(min_section_characters=5))

    chunks = await chunks_of(chunker, "# Shop\n\n## Refunds\nFive days.\n")

    assert [(chunk.heading_path, chunk.text) for chunk in chunks] == [
        ("Shop > Refunds", "Five days.")
    ]


async def test_the_window_of_a_sentence_holds_its_neighbors():
    chunker = SentenceWindowChunker(config=SentenceWindowChunking(window_sentences=1))

    chunks = await chunks_of(
        chunker, "We sell shoes. Refunds take days. Shipping is flat. Call us."
    )

    assert [
        (
            chunk.text,
            chunk.parent
            and (chunk.parent.text, chunk.parent.first_ordinal, chunk.parent.last_ordinal),
        )
        for chunk in chunks
    ] == [
        ("We sell shoes.", ("We sell shoes. Refunds take days.", 0, 1)),
        ("Refunds take days.", ("We sell shoes. Refunds take days. Shipping is flat.", 0, 2)),
        ("Shipping is flat.", ("Refunds take days. Shipping is flat. Call us.", 1, 3)),
        ("Call us.", ("Shipping is flat. Call us.", 2, 3)),
    ]


async def test_each_part_of_a_long_table_repeats_its_header():
    rows = "".join(f"| shoe {number} | {number} |\n" for number in range(1, 42))

    chunks = await chunks_of(
        TableRowsChunker(), f"# Prices\n\nIn euros.\n\n| item | price |\n| --- | --- |\n{rows}"
    )

    assert [chunk.heading_path for chunk in chunks] == ["Prices", "Prices", "Prices"]
    prose, first_part, second_part = (chunk.text for chunk in chunks)
    assert prose == "In euros."
    assert "| shoe 40 | 40 |" in first_part
    assert second_part == "| item | price |\n| --- | --- |\n| shoe 41 | 41 |"


async def test_a_spreadsheet_becomes_one_profile_with_its_counts():
    concept = concept_with(
        "| item | price |\n| --- | --- |\n| boot | 40 |\n| shoe | 20 |\n| sock | 6 |"
    ).model_copy(update={"asset_path": "prices.csv", "summary": "Prices in euros.\n\nOld text."})

    result = await TableProfileChunker().chunk(
        ChunkingRequest(knowledge_base_id="shop", concept=concept)
    )

    [profile] = result.chunks
    assert "3 rows. Each row has 2 columns.\n\nPrices in euros.\n\nColumns:" in profile.text
    assert "- price: number, from 6 to 40, mean 22.00" in profile.text
    assert "Old text." not in profile.text


async def test_a_document_with_no_spreadsheet_keeps_its_own_text():
    chunks = await chunks_of(TableProfileChunker(), "A refund takes five days.")

    assert [chunk.text for chunk in chunks] == ["A refund takes five days."]
