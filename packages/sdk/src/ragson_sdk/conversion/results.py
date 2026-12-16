from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    SourceDocument,
)
from ragson_sdk.core.schemas import ModelUsage


def converted_from_markdown(
    document: SourceDocument,
    converter: DocumentConverterName,
    markdown: str,
    *,
    title: str | None = None,
    pages: int | None = None,
    usage: ModelUsage = ModelUsage(),
) -> ConversionResult:
    """Parses every block of the text, so call it in a worker thread for a whole document."""
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(
        document=document,
        status=ConversionStatus.CONVERTED,
        converter=converter,
        title=title or first_heading_title(blocks),
        blocks=blocks,
        markdown=markdown,
        pages=pages,
        usage=usage,
    )


def parsed_document(
    document: SourceDocument,
    converter: DocumentConverterName,
    markdown: str,
    *,
    pages: int | None = None,
    usage: ModelUsage = ModelUsage(),
) -> ConversionResult:
    """The text of a document parser. It sees no heading levels, so any heading can be the title."""
    conversion = converted_from_markdown(document, converter, markdown, pages=pages, usage=usage)
    if conversion.title is not None:
        return conversion
    first_heading = next((block for block in conversion.blocks if block.kind == "heading"), None)
    return conversion.model_copy(update={"title": first_heading.text if first_heading else None})


def failed_conversion(
    document: SourceDocument, converter: DocumentConverterName, error: str
) -> ConversionResult:
    return ConversionResult(
        document=document, status=ConversionStatus.FAILED, converter=converter, error=error
    )


def skipped_conversion(
    document: SourceDocument, converter: DocumentConverterName, limitation: ConversionLimitation
) -> ConversionResult:
    return ConversionResult(
        document=document,
        status=ConversionStatus.SKIPPED,
        converter=converter,
        limitation=limitation,
    )
