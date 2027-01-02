from collections.abc import Sequence
from typing import Final

from markdown_it import MarkdownIt
from markdown_it.token import Token

from ragson_sdk.conversion.schemas import BlockKind, DocumentBlock, TableData

TOP_LEVEL = 0
LIST_ITEM_LEVEL = 1
TITLE_HEADING_LEVEL = 1
SOURCE_SLICED_KINDS: dict[str, BlockKind] = {
    "paragraph_open": "paragraph",
    "blockquote_open": "quote",
    "fence": "code",
    "code_block": "code",
    "html_block": "paragraph",
    "hr": "rule",
}
LIST_OPENING_TOKENS = frozenset({"bullet_list_open", "ordered_list_open"})


# The rules of the parser take longer to set up than most documents take to parse. A parse keeps
# its state in its own objects, so threads share it.
MARKDOWN_PARSER: Final = MarkdownIt("commonmark").enable("table")


def _source_slice(lines: Sequence[str], token: Token) -> str:
    if token.map is None:
        return token.content.strip()
    first_line, end_line = token.map
    return "\n".join(lines[first_line:end_line]).strip("\n").rstrip()


def _closing_index(tokens: Sequence[Token], opening_index: int) -> int:
    closing_type = tokens[opening_index].type.removesuffix("_open") + "_close"
    opening_level = tokens[opening_index].level
    return next(
        index
        for index in range(opening_index + 1, len(tokens))
        if tokens[index].type == closing_type and tokens[index].level == opening_level
    )


def _inline_text(tokens: Sequence[Token], opening_index: int) -> str:
    return tokens[opening_index + 1].content.strip()


def _list_items(tokens: Sequence[Token]) -> tuple[str, ...]:
    return tuple(
        next(
            (inner.content.strip() for inner in tokens[index + 1 :] if inner.type == "inline"),
            "",
        )
        for index, token in enumerate(tokens)
        if token.type == "list_item_open" and token.level == tokens[0].level + LIST_ITEM_LEVEL
    )


def _table_data(tokens: Sequence[Token]) -> TableData:
    header: list[str] = []
    rows: list[tuple[str, ...]] = []
    current_row: list[str] = []
    for index, token in enumerate(tokens):
        if token.type == "tr_open":
            current_row = []
        elif token.type in ("th_open", "td_open"):
            current_row.append(tokens[index + 1].content.strip())
        elif token.type == "tr_close" and not header:
            header = current_row
        elif token.type == "tr_close":
            rows.append(tuple(current_row))
    return TableData(header=tuple(header), rows=tuple(rows))


def _block_at(tokens: Sequence[Token], index: int, lines: Sequence[str]) -> DocumentBlock | None:
    token = tokens[index]
    if token.type == "heading_open":
        return DocumentBlock(
            kind="heading", text=_inline_text(tokens, index), level=int(token.tag.removeprefix("h"))
        )
    if token.type in LIST_OPENING_TOKENS:
        list_tokens = tokens[index : _closing_index(tokens, index) + 1]
        return DocumentBlock(
            kind="list",
            text=_source_slice(lines, token),
            ordered=token.type == "ordered_list_open",
            items=_list_items(list_tokens),
        )
    if token.type == "table_open":
        table_tokens = tokens[index : _closing_index(tokens, index) + 1]
        return DocumentBlock(
            kind="table", text=_source_slice(lines, token), table=_table_data(table_tokens)
        )
    kind = SOURCE_SLICED_KINDS.get(token.type)
    if kind is None:
        return None
    return DocumentBlock(kind=kind, text=_source_slice(lines, token))


def blocks_from_markdown(markdown: str) -> tuple[DocumentBlock, ...]:
    normalized = markdown.replace("\r\n", "\n").replace("\r", "\n")
    tokens = MARKDOWN_PARSER.parse(normalized)
    lines = normalized.split("\n")
    top_level_blocks = (
        _block_at(tokens, index, lines)
        for index, token in enumerate(tokens)
        if token.level == TOP_LEVEL
    )
    return tuple(block for block in top_level_blocks if block is not None and block.text)


def first_heading_title(blocks: Sequence[DocumentBlock]) -> str | None:
    return next(
        (
            block.text
            for block in blocks
            if block.kind == "heading" and block.level == TITLE_HEADING_LEVEL
        ),
        None,
    )
