import pytest

from rag_sdk.conversion.schemas import DocumentFormat
from rag_sdk.source_documents.errors import (
    SourceDocumentNotFoundError,
    TabularSourceDocumentError,
)
from rag_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from rag_sdk.source_documents.schemas import SourceDocumentRequest

DECK_MARKDOWN = "# Q3 sales review\n\n## Regional results\n\nEMEA grew 12 percent."


@pytest.fixture
def reader(tmp_path):
    for knowledge_base_id in ("sales", "operations"):
        (tmp_path / knowledge_base_id / "converted").mkdir(parents=True)
    (tmp_path / "operations" / "converted" / "q3-sales-review.pptx.md").write_text(DECK_MARKDOWN)
    (tmp_path / "operations" / "upload.json").write_text("{}")
    return ConvertedMarkdownReader(
        converted_directory_of=lambda knowledge_base_id: tmp_path / knowledge_base_id / "converted"
    )


def _read(reader, file_name):
    return reader.read(
        SourceDocumentRequest(knowledge_base_ids=("sales", "operations"), file_name=file_name)
    )


def test_reader_returns_the_converted_markdown_from_any_queried_knowledge_base(reader):
    document = _read(reader, "q3-sales-review.pptx")
    assert document.markdown == DECK_MARKDOWN
    assert document.knowledge_base_id == "operations"
    assert document.document_format is DocumentFormat.PPTX


def test_reader_refuses_tables(reader):
    with pytest.raises(TabularSourceDocumentError):
        _read(reader, "travel-expenses-2026.csv")


@pytest.mark.parametrize(
    "file_name",
    ["../upload.json", "../../.env", "converted/../../upload.json", "..", "missing.pdf", "notes"],
)
def test_reader_never_leaves_the_converted_folder(reader, file_name):
    with pytest.raises(SourceDocumentNotFoundError):
        _read(reader, file_name)
