from bs4 import BeautifulSoup
from markdownify import MarkdownConverter
from typing_extensions import override

from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
)

HTML_PARSER = "html.parser"
ATX_HEADINGS = "ATX"
BULLET_MARKERS = "-"


def _page_title(soup: BeautifulSoup) -> str | None:
    title = soup.title.get_text(strip=True) if soup.title else ""
    return title or None


class MarkdownifyHtmlConverter(DocumentConverter):
    name = DocumentConverterName.MARKDOWNIFY

    @override
    def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        soup = BeautifulSoup(document.path.read_bytes(), HTML_PARSER)
        content = soup.body or soup
        converter = MarkdownConverter(heading_style=ATX_HEADINGS, bullets=BULLET_MARKERS)
        markdown = f"{converter.convert_soup(content).strip()}\n"
        blocks = blocks_from_markdown(markdown)
        return ConversionResult(
            document=document,
            status=ConversionStatus.CONVERTED,
            converter=self.name,
            title=_page_title(soup) or first_heading_title(blocks),
            blocks=blocks,
            markdown=markdown,
        )
