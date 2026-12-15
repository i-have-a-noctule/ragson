import re

from bs4 import BeautifulSoup
from markdownify import MarkdownConverter

HTML_PARSER = "html.parser"
HTML_TABLE = re.compile(r"<table\b.*?</table>", re.DOTALL | re.IGNORECASE)
HTML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
FIGURE_TAG = re.compile(r"</?(?:figure|figcaption)\b[^>]*>", re.IGNORECASE)
IMAGE_LINK = re.compile(r"!\[[^\]]*\]\([^)]*\)")
PARAGRAPH_BREAK = "\n\n"
BLANK_LINES = re.compile(r"\n{3,}")


def _markdown_table(table: re.Match[str]) -> str:
    converter = MarkdownConverter(table_infer_header=True)
    markdown = converter.convert_soup(BeautifulSoup(table.group(), HTML_PARSER))
    return f"{PARAGRAPH_BREAK}{markdown.strip()}{PARAGRAPH_BREAK}"


def plain_markdown(vendor_markdown: str) -> str:
    """Parsers mix HTML tables, page comments and links to images they cut out into Markdown.

    The chunkers read Markdown tables only, and the images are not stored.
    """
    text = HTML_COMMENT.sub("", vendor_markdown)
    text = HTML_TABLE.sub(_markdown_table, text)
    text = IMAGE_LINK.sub("", FIGURE_TAG.sub("", text))
    return f"{BLANK_LINES.sub(PARAGRAPH_BREAK, text).strip()}\n"
