import hashlib
from pathlib import Path

import pytest

from ragson_sdk.conversion.converters.image_notice import ImageNoticeConverter
from ragson_sdk.conversion.converters.passthrough import PassthroughConverter
from ragson_sdk.conversion.converters.routing import RoutingDocumentConverter
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.integrations.anydoc.document_converter import AnydocDocumentConverter
from ragson_sdk.integrations.markdownify.html_converter import MarkdownifyHtmlConverter


async def convert(converter, tmp_path: Path, file_name: str, content: bytes) -> ConversionResult:
    path = tmp_path / file_name
    path.write_bytes(content)
    document = SourceDocument(
        file_name=file_name,
        path=path,
        format=detect_document_format(file_name),
        sha256=hashlib.sha256(content).hexdigest(),
        size_bytes=len(content),
    )
    return await converter.convert(ConversionRequest(document=document))


def test_markdown_blocks_keep_structure_and_source_text():
    blocks = blocks_from_markdown(
        "# Title\n\nSome *text*.\n\n1. one\n2. two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n"
        "```py\ncode\n```\n\n## Sub\n"
    )
    assert [block.kind for block in blocks] == [
        "heading",
        "paragraph",
        "list",
        "table",
        "code",
        "heading",
    ]
    assert blocks[1].text == "Some *text*."
    assert blocks[2].ordered and blocks[2].items == ("one", "two")
    assert blocks[3].table is not None
    assert blocks[3].table.header == ("a", "b")
    assert blocks[3].table.rows == (("1", "2"),)
    assert blocks[5].level == 2
    assert first_heading_title(blocks) == "Title"


def test_formats_are_detected_by_extension_and_unknown_ones_rejected():
    assert detect_document_format("Report.DOCX") is DocumentFormat.DOCX
    assert detect_document_format("sheet.xlsm") is DocumentFormat.XLSX
    assert detect_document_format("photo.jpeg") is DocumentFormat.IMAGE
    with pytest.raises(UnsupportedDocumentFormatError):
        detect_document_format("archive.zip")


async def test_passthrough_strips_frontmatter_and_splits_plain_text(tmp_path):
    markdown = await convert(
        PassthroughConverter(), tmp_path, "note.md", b"---\ntype: guide\n---\n# Note\n\nBody.\n"
    )
    assert markdown.status is ConversionStatus.CONVERTED
    assert markdown.title == "Note"
    assert "type: guide" not in markdown.markdown

    text = await convert(PassthroughConverter(), tmp_path, "plain.txt", b"First.\n\n\nSecond.\n")
    assert [block.text for block in text.blocks] == ["First.", "Second."]
    assert text.title is None


async def test_images_are_skipped_with_the_ocr_limitation(tmp_path):
    result = await convert(ImageNoticeConverter(), tmp_path, "scan.png", b"\x89PNG")
    assert result.status is ConversionStatus.SKIPPED
    assert result.limitation is ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED


async def test_routing_converter_delegates_by_format(tmp_path):
    router = RoutingDocumentConverter(
        converters_by_format={DocumentFormat.MARKDOWN: PassthroughConverter()}
    )
    converted = await convert(router, tmp_path, "a.md", b"# A\n")
    assert converted.status is ConversionStatus.CONVERTED
    with pytest.raises(UnsupportedDocumentFormatError):
        await convert(router, tmp_path, "a.txt", b"text")


async def test_anydoc_converts_csv_tables_and_reports_broken_files(tmp_path):
    people = b"name,age\nana,3\nbob,4\n"
    csv = await convert(AnydocDocumentConverter(), tmp_path, "people.csv", people)
    assert csv.status is ConversionStatus.CONVERTED
    table = csv.blocks[0].table
    assert table is not None
    assert table.header == ("name", "age")
    assert table.rows == (("ana", "3"), ("bob", "4"))

    broken = await convert(AnydocDocumentConverter(), tmp_path, "broken.pdf", b"not really a pdf")
    assert broken.status is ConversionStatus.FAILED
    assert broken.error


async def test_html_converter_uses_page_title_and_drops_scripts(tmp_path):
    html = (
        "<html><head><meta charset='latin-1'><title>Guía</title><script>var x;</script></head>"
        "<body><h1>Hola</h1><p>Café</p><ul><li>uno</li><li>dos</li></ul></body></html>"
    ).encode("latin-1")
    result = await convert(MarkdownifyHtmlConverter(), tmp_path, "page.html", html)
    assert result.title == "Guía"
    assert "var x" not in result.markdown
    assert [block.kind for block in result.blocks] == ["heading", "paragraph", "list"]
    assert result.blocks[1].text == "Café"


async def test_markdown_with_broken_front_matter_fails_alone(tmp_path):
    result = await convert(
        PassthroughConverter(), tmp_path, "bad.md", b"---\ntitle: [unclosed\n---\n# Bad\n"
    )
    assert result.status is ConversionStatus.FAILED
    assert result.error is not None
