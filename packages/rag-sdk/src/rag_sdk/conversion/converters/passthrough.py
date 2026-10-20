import re

import frontmatter
import yaml
from typing_extensions import override

from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentBlock,
    DocumentConverterName,
    DocumentFormat,
)

PARAGRAPH_BREAK_PATTERN = re.compile(r"\n\s*\n")
TEXT_ENCODING = "utf-8"


def _text_paragraphs(text: str) -> tuple[DocumentBlock, ...]:
    paragraphs = (paragraph.strip() for paragraph in PARAGRAPH_BREAK_PATTERN.split(text))
    return tuple(
        DocumentBlock(kind="paragraph", text=paragraph) for paragraph in paragraphs if paragraph
    )


class PassthroughConverter(DocumentConverter):
    name = DocumentConverterName.PASSTHROUGH

    @override
    def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        decoded = document.path.read_bytes().decode(TEXT_ENCODING, errors="replace")
        if document.format is DocumentFormat.TEXT:
            blocks = _text_paragraphs(decoded)
            markdown = "\n\n".join(block.text for block in blocks)
        else:
            try:
                markdown = frontmatter.loads(decoded).content
            except yaml.YAMLError as error:
                return ConversionResult(
                    document=document,
                    status=ConversionStatus.FAILED,
                    converter=self.name,
                    error=f"unreadable front matter: {error}",
                )
            blocks = blocks_from_markdown(markdown)
        return ConversionResult(
            document=document,
            status=ConversionStatus.CONVERTED,
            converter=self.name,
            title=first_heading_title(blocks),
            blocks=blocks,
            markdown=markdown,
        )
