import pytest

from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from ragson_sdk.source_documents.schemas import SourceDocumentRequest
from ragson_sdk.testing.knowledge import write_asset

DECK_MARKDOWN = "# Q3 sales review\n\n## Regional results\n\nEMEA grew 12 percent."


@pytest.fixture
def reader(tmp_path):
    (tmp_path / "sales").mkdir()
    write_asset(tmp_path / "operations", "decks/q3-sales-review.pptx", parse=DECK_MARKDOWN)
    (tmp_path / "upload.json").write_text("{}")
    return ConvertedMarkdownReader(
        knowledge_base_root_of=lambda knowledge_base_id: tmp_path / knowledge_base_id
    )


def _read(reader, asset_path, knowledge_base_id="operations"):
    return reader.read(
        SourceDocumentRequest(knowledge_base_id=knowledge_base_id, asset_path=asset_path)
    )


def test_reader_returns_the_converted_markdown_of_an_asset_path(reader):
    document = _read(reader, "decks/q3-sales-review.pptx")
    assert document.markdown == DECK_MARKDOWN
    assert document.knowledge_base_id == "operations"
    assert document.file_name == "q3-sales-review.pptx"
    assert document.document_format is DocumentFormat.PPTX


def test_reader_returns_the_converted_text_of_a_table(reader, tmp_path):
    table_markdown = "| trip | amount |\n| --- | --- |\n| TR-1 | 12.40 |"
    write_asset(tmp_path / "sales", "travel-expenses-2026.csv", parse=table_markdown)
    document = _read(reader, "travel-expenses-2026.csv", knowledge_base_id="sales")
    assert document.markdown == table_markdown
    assert document.document_format is DocumentFormat.CSV


@pytest.mark.parametrize(
    "file_name",
    [
        "../upload.json",
        "../../.env",
        "decks/../../upload.json",
        "..",
        "/decks/q3-sales-review.pptx",
        ".parsed/decks/q3-sales-review.pptx.md",
        "q3-sales-review.pptx",
        "missing.pdf",
        "notes",
    ],
)
def test_reader_never_leaves_the_parse_cache(reader, file_name):
    with pytest.raises(SourceDocumentNotFoundError):
        _read(reader, file_name)
