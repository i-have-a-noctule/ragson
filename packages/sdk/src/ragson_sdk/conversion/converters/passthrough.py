import re
from typing import override

import frontmatter
import yaml

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from ragson_sdk.conversion.results import failed_conversion
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentBlock,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking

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
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        return await run_blocking(BlockingPool.FILES_AND_CPU, self._read, request.document)

    def _read(self, document: SourceDocument) -> ConversionResult:
        decoded = document.path.read_bytes().decode(TEXT_ENCODING, errors="replace")
        if document.format is DocumentFormat.TEXT:
            blocks = _text_paragraphs(decoded)
            markdown = "\n\n".join(block.text for block in blocks)
        else:
            try:
                markdown = frontmatter.loads(decoded).content
            except yaml.YAMLError as error:
                return failed_conversion(document, self.name, f"unreadable front matter: {error}")
            blocks = blocks_from_markdown(markdown)
        return ConversionResult(
            document=document,
            status=ConversionStatus.CONVERTED,
            converter=self.name,
            title=first_heading_title(blocks),
            blocks=blocks,
            markdown=markdown,
        )
