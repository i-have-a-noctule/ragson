from typing import override

from bs4 import BeautifulSoup
from markdownify import MarkdownConverter

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.results import converted_from_markdown
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking

HTML_PARSER = "html.parser"
ATX_HEADINGS = "ATX"
BULLET_MARKERS = "-"


def _page_title(soup: BeautifulSoup) -> str | None:
    title = soup.title.get_text(strip=True) if soup.title else ""
    return title or None


class MarkdownifyHtmlConverter(DocumentConverter):
    name = DocumentConverterName.MARKDOWNIFY

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        return await run_blocking(BlockingPool.LONG_JOB, self._read, request.document)

    def _read(self, document: SourceDocument) -> ConversionResult:
        soup = BeautifulSoup(document.path.read_bytes(), HTML_PARSER)
        content = soup.body or soup
        converter = MarkdownConverter(heading_style=ATX_HEADINGS, bullets=BULLET_MARKERS)
        markdown = f"{converter.convert_soup(content).strip()}\n"
        return converted_from_markdown(document, self.name, markdown, title=_page_title(soup))
