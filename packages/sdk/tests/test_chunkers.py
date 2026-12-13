import pytest
from hypothesis import given
from hypothesis import strategies as st
from pydantic import ValidationError

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.breadcrumbs import BREADCRUMB_SEPARATOR, breadcrumb_of
from ragson_sdk.chunking.catalog import CHUNKING_CONFIG_CLASSES
from ragson_sdk.chunking.chunkers.fixed_size import FixedSizeChunker
from ragson_sdk.chunking.chunkers.markdown_headings import MarkdownHeadingChunker
from ragson_sdk.chunking.chunkers.recursive import RecursiveChunker
from ragson_sdk.chunking.chunkers.semantic import SemanticChunker
from ragson_sdk.chunking.chunkers.sentence import SentenceChunker
from ragson_sdk.chunking.chunkers.whole_document import WholeDocumentChunker
from ragson_sdk.chunking.factory import build_chunker, build_chunker_router, default_chunking_config
from ragson_sdk.chunking.routing import content_kind_of
from ragson_sdk.chunking.schemas import (
    ChunkerName,
    ChunkingRequest,
    ContentKind,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    chunking_config_adapter,
)
from ragson_sdk.chunking.text_splitting import percentile
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.knowledge.schemas import ConceptDoc, SourceRef
from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.testing.embeddings import FakeEmbeddingModel

KNOWLEDGE_BASE_ID = "test-knowledge-base"
WORDS = st.text(alphabet=st.sampled_from("abcdefghij"), min_size=1, max_size=12)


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
        await chunker.chunk(
            ChunkingRequest(knowledge_base_id=KNOWLEDGE_BASE_ID, concept=make_concept(body))
        )
    ).chunks


async def test_whole_doc_chunker_returns_single_stripped_chunk():
    concept = make_concept("# Heading\n\nlong body  \n")

    chunks = await chunk_body(WholeDocumentChunker(), concept.body)

    assert len(chunks) == 1
    assert chunks[0].chunk_id == "concepts/test.md::0"
    assert chunks[0].ordinal == 0
    assert chunks[0].text == concept.body.strip()


async def test_fixed_size_chunker_slides_windows_with_exact_overlap():
    body = "".join(chr(ord("a") + position % 26) for position in range(1000))
    config = FixedSizeChunking(chunk_size=300, chunk_overlap=50)

    chunks = await chunk_body(FixedSizeChunker(config=config), body)

    assert [len(chunk.text) for chunk in chunks[:-1]] == [300] * (len(chunks) - 1)
    assert chunks[1].text.startswith(chunks[0].text[-50:])
    assert chunks[-1].text.endswith(body[-20:])


@given(body=st.text(alphabet=st.sampled_from("ab \n."), min_size=1, max_size=900))
async def test_fixed_size_chunker_covers_whole_text_within_bound(body):
    config = FixedSizeChunking(chunk_size=120, chunk_overlap=20)

    chunks = await chunk_body(FixedSizeChunker(config=config), body)

    assert all(len(chunk.text) <= config.chunk_size for chunk in chunks)
    joined = "".join(chunk.text for chunk in chunks)
    assert all(character in joined for character in set(body.strip()) - {" ", "\n"})


async def test_recursive_chunker_prefers_paragraph_boundaries():
    paragraphs = [f"paragraph {index} " + "word " * 20 for index in range(8)]
    body = "\n\n".join(paragraphs)
    config = RecursiveChunking(chunk_size=250, chunk_overlap=0)

    chunks = await chunk_body(RecursiveChunker(config=config), body)

    assert len(chunks) > 1
    assert all(len(chunk.text) <= config.chunk_size for chunk in chunks)
    assert all(chunk.text.startswith("paragraph") for chunk in chunks)


async def test_recursive_chunker_keeps_sentence_punctuation_when_splitting_sentences():
    body = (
        "Any customer can ask to escalate a ticket to SEV-1. "
        "The Customer Success lead decides within 15 minutes."
    )
    config = RecursiveChunking(chunk_size=100, chunk_overlap=0)

    chunks = await chunk_body(RecursiveChunker(config=config), body)

    assert [chunk.text for chunk in chunks] == [
        "Any customer can ask to escalate a ticket to SEV-1.",
        "The Customer Success lead decides within 15 minutes.",
    ]


@given(paragraphs=st.lists(st.lists(WORDS, min_size=1, max_size=40), min_size=1, max_size=8))
async def test_recursive_chunker_keeps_every_word_within_bound(paragraphs):
    body = "\n\n".join(" ".join(words) for words in paragraphs)
    config = RecursiveChunking(chunk_size=100, chunk_overlap=20)

    chunks = await chunk_body(RecursiveChunker(config=config), body)

    assert all(len(chunk.text) <= config.chunk_size for chunk in chunks)
    chunk_words = {word for chunk in chunks for word in chunk.text.split()}
    assert {word for words in paragraphs for word in words} <= chunk_words


async def test_sentence_chunker_groups_sentences_with_overlap():
    body = " ".join(f"Sentence number {index}." for index in range(10))
    config = SentenceChunking(sentences_per_chunk=4, sentence_overlap=1)

    chunks = await chunk_body(SentenceChunker(config=config), body)

    assert (
        chunks[0].text
        == "Sentence number 0. Sentence number 1. Sentence number 2. Sentence number 3."
    )
    assert chunks[1].text.startswith("Sentence number 3.")
    assert chunks[-1].text.endswith("Sentence number 9.")


async def test_markdown_heading_chunker_tracks_headings_and_merges_tiny_sections():
    body = (
        "intro preamble\n\n"
        "# Top\n\n" + "a" * 250 + "\n\n"
        "## Child\n\n" + "b" * 250 + "\n\n"
        "# Other\n\n" + "c" * 250 + "\n\n"
        "# Tiny\n\nsmall\n"
    )

    chunks = await chunk_body(MarkdownHeadingChunker(config=MarkdownHeadingsChunking()), body)
    heading_paths = [chunk.heading_path for chunk in chunks]

    assert None in heading_paths
    assert "Top" in heading_paths
    assert "Top > Child" in heading_paths
    assert "Other" in heading_paths
    assert all("Tiny" not in heading_path for heading_path in heading_paths if heading_path)
    assert any("small" in chunk.text for chunk in chunks)


async def test_semantic_chunker_splits_where_topics_change():
    first_topic = " ".join(["Neo4j stores graph nodes and graph edges."] * 4)
    second_topic = " ".join(["Invoices are paid within thirty days."] * 4)
    config = SemanticChunking(breakpoint_percentile=90, sentence_buffer_size=0)

    chunks = await chunk_body(
        SemanticChunker(config=config, embedding_model=FakeEmbeddingModel()),
        f"{first_topic} {second_topic}",
    )

    assert len(chunks) == 2
    assert "Invoices" not in chunks[0].text
    assert "Neo4j" not in chunks[1].text


def test_percentile_interpolates_between_ranks():
    assert percentile([1.0, 2.0, 3.0, 4.0, 5.0], 50) == 3.0
    assert percentile([0.0, 10.0], 95) == pytest.approx(9.5)


def test_chunking_configs_reject_overlap_not_smaller_than_window():
    with pytest.raises(ValidationError, match="chunk_overlap"):
        RecursiveChunking(chunk_size=200, chunk_overlap=200)
    with pytest.raises(ValidationError, match="sentence_overlap"):
        SentenceChunking(sentences_per_chunk=3, sentence_overlap=3)
    with pytest.raises(ValidationError):
        chunking_config_adapter.validate_python({"chunker": "nope"})


def test_build_chunker_and_default_config_follow_requested_parameters():
    default_config = default_chunking_config(
        chunker=ChunkerName.RECURSIVE, chunk_size=900, chunk_overlap=100
    )

    assert default_config.chunker is ChunkerName.RECURSIVE
    assert isinstance(default_config, RecursiveChunking)
    assert default_config.chunk_size == 900
    embedding_model = FakeEmbeddingModel()
    assert build_chunker(default_config, embedding_model=embedding_model).name == (
        ChunkerName.RECURSIVE
    )
    for chunker_name in CHUNKING_CONFIG_CLASSES:
        config = chunking_config_adapter.validate_python({"chunker": chunker_name})
        assert build_chunker(config, embedding_model=embedding_model).name == chunker_name


TABLE_PROFILE_BODY = "\n".join(
    [
        "Table `travel_expenses` from travel-expenses.csv.",
        *(f"- column_{position}: number, from 1 to 99" for position in range(200)),
    ]
)


async def test_router_keeps_a_table_profile_as_one_chunk():
    table_concept = ConceptDoc(
        path="tables/travel_expenses.md",
        concept_type="reference",
        title="Travel expenses",
        body=TABLE_PROFILE_BODY,
        content_hash="hash",
        sources=(
            SourceRef(resource="upload://travel/travel-expenses.csv"),
            SourceRef(resource="table://travel/travel_expenses"),
        ),
    )
    router = build_chunker_router(RecursiveChunking(), embedding_model=FakeEmbeddingModel())
    assert content_kind_of(table_concept, TabularStrategy.TABLE_PROFILES) is (
        ContentKind.PROFILE_CONCEPT
    )
    table_chunks = (
        await router.chunk(
            ChunkingRequest(knowledge_base_id=KNOWLEDGE_BASE_ID, concept=table_concept)
        )
    ).chunks
    prose_chunks = (
        await router.chunk(
            ChunkingRequest(
                knowledge_base_id=KNOWLEDGE_BASE_ID, concept=make_concept(TABLE_PROFILE_BODY)
            )
        )
    ).chunks
    assert len(table_chunks) == 1
    assert len(prose_chunks) > 1
    assert router.name is ChunkerName.RECURSIVE


DECK_CONCEPT = ConceptDoc(
    path="sales/regional-results.md",
    concept_type="concept",
    title="Regional results",
    body="# Regional results\n\nEMEA grew 12 percent.\n\n## North\n\nNorth grew 4 percent.",
    content_hash="hash",
    sources=(SourceRef(resource="upload://sales/q3-sales-review.pptx"),),
)


async def test_breadcrumb_starts_each_chunk_and_changes_its_hash():
    chunker = RecursiveChunker(config=RecursiveChunking())
    plain = (
        await chunker.chunk(ChunkingRequest(knowledge_base_id="sales", concept=DECK_CONCEPT))
    ).chunks
    with_breadcrumb = (
        await chunker.chunk(
            ChunkingRequest(
                knowledge_base_id="sales", concept=DECK_CONCEPT, include_breadcrumb=True
            )
        )
    ).chunks
    assert plain[0].breadcrumb is None
    assert (
        with_breadcrumb[0].breadcrumb
        == f"q3-sales-review.pptx{BREADCRUMB_SEPARATOR}Regional results"
    )
    assert with_breadcrumb[0].text.startswith(
        f"q3-sales-review.pptx{BREADCRUMB_SEPARATOR}Regional results\n\n"
    )
    assert with_breadcrumb[0].content_hash != plain[0].content_hash


async def test_breadcrumb_adds_the_heading_path_and_falls_back_to_the_concept_path():
    chunker = MarkdownHeadingChunker(config=MarkdownHeadingsChunking(min_section_characters=0))
    imported_concept = DECK_CONCEPT.model_copy(update={"sources": ()})
    breadcrumbs = [
        chunk.breadcrumb
        for chunk in (
            await chunker.chunk(
                ChunkingRequest(
                    knowledge_base_id="sales", concept=imported_concept, include_breadcrumb=True
                )
            )
        ).chunks
    ]
    assert breadcrumbs[-1] == BREADCRUMB_SEPARATOR.join(
        ("sales/regional-results.md", "Regional results", "North")
    )


def test_old_chunking_configs_load_without_a_breadcrumb():
    config = chunking_config_adapter.validate_python({"chunker": "recursive", "chunk_size": 500})
    assert config.include_breadcrumb is False


def spreadsheet_concept(rows: int) -> ConceptDoc:
    data_rows = "\n".join(f"| Team {row} | {row * 10} |" for row in range(rows))
    return ConceptDoc(
        path="finance/budget.xlsx.md",
        concept_type="reference",
        title="Budget",
        asset_path="finance/budget.xlsx",
        summary="The yearly budget of each team.\n\n## Related",
        body=f"## Budget\n\n| Team | Cost |\n| --- | --- |\n{data_rows}",
        content_hash="hash",
    )


def test_a_spreadsheet_asset_follows_the_table_strategy_of_the_index():
    spreadsheet = spreadsheet_concept(rows=100)

    assert content_kind_of(spreadsheet, TabularStrategy.TABLE_PROFILES) is ContentKind.TABLE_PROFILE
    assert content_kind_of(spreadsheet, TabularStrategy.ROWS_AS_TEXT) is ContentKind.TABLE_ROWS
    assert content_kind_of(make_concept("Prose."), TabularStrategy.ROWS_AS_TEXT) is (
        ContentKind.PROSE
    )


async def test_a_spreadsheet_gives_one_profile_chunk_per_table_or_a_chunk_per_forty_rows():
    spreadsheet = spreadsheet_concept(rows=100)
    profiles = build_chunker_router(RecursiveChunking(), embedding_model=FakeEmbeddingModel())
    rows = build_chunker_router(
        RecursiveChunking(tabular_strategy=TabularStrategy.ROWS_AS_TEXT),
        embedding_model=FakeEmbeddingModel(),
    )
    request = ChunkingRequest(knowledge_base_id=KNOWLEDGE_BASE_ID, concept=spreadsheet)

    (profile,) = (await profiles.chunk(request)).chunks
    row_chunks = (await rows.chunk(request)).chunks

    table_id = f"{asset_table_identifier('finance/budget.xlsx')}__budget"
    assert f"Table `{table_id}` from budget.xlsx" in profile.text
    assert "The yearly budget of each team." in profile.text
    assert "## Related" not in profile.text
    assert [chunk.text.count("| Team ") - 1 for chunk in row_chunks] == [40, 40, 20]
    assert all(chunk.text.startswith("| Team | Cost |") for chunk in row_chunks)
    assert {chunk.heading_path for chunk in row_chunks} == {"Budget"}


def test_the_breadcrumb_of_an_asset_starts_with_its_file_name():
    assert breadcrumb_of(spreadsheet_concept(rows=1), None).startswith("budget.xlsx")


def test_old_chunking_configs_load_with_table_profiles():
    config = chunking_config_adapter.validate_python({"chunker": "recursive"})
    assert config.tabular_strategy is TabularStrategy.TABLE_PROFILES
