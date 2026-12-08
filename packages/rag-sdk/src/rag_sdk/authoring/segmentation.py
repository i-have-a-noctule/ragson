import re
from collections import defaultdict
from collections.abc import Sequence
from pathlib import PurePath

from rag_sdk.authoring.schemas import HeadingSection, HybridTopicComposerConfig, KnowledgeUnit
from rag_sdk.conversion.block_rendering import render_block, render_blocks, render_table
from rag_sdk.conversion.schemas import (
    MAXIMUM_HEADING_LEVEL,
    ConversionResult,
    DocumentBlock,
    TableData,
)

DOCUMENT_SECTION_LEVEL = 0
TITLE_HEADING_LEVEL = 1
UNIT_SUBHEADING_LEVEL = 2
UNIT_KEY_DIGEST_LENGTH = 12
FILE_STEM_SEPARATORS = re.compile(r"[\s_\-]+")
GENERIC_TITLES = frozenset(
    {
        "introduction",
        "overview",
        "summary",
        "conclusion",
        "background",
        "notes",
        "general",
        "introducción",
        "resumen",
        "conclusión",
    }
)


def document_title_of(conversion: ConversionResult) -> str:
    if conversion.title:
        return conversion.title
    stem = PurePath(conversion.document.file_name).stem
    words = FILE_STEM_SEPARATORS.sub(" ", stem).strip() or conversion.document.file_name
    return f"{words[:1].upper()}{words[1:]}"


def _is_heading(block: DocumentBlock) -> bool:
    return block.kind == "heading"


def _without_title_heading(blocks: Sequence[DocumentBlock]) -> Sequence[DocumentBlock]:
    title_headings = [
        block for block in blocks if _is_heading(block) and block.level == TITLE_HEADING_LEVEL
    ]
    starts_with_sole_title = (
        len(title_headings) == 1 and bool(blocks) and blocks[0] is title_headings[0]
    )
    return blocks[1:] if starts_with_sole_title else blocks


def _section_from(
    blocks: Sequence[DocumentBlock],
    start: int,
    *,
    title: str,
    level: int,
    heading_path: tuple[str, ...],
) -> tuple[HeadingSection, int]:
    index = start
    own_blocks: list[DocumentBlock] = []
    while index < len(blocks) and not _is_heading(blocks[index]):
        own_blocks.append(blocks[index])
        index += 1
    children: list[HeadingSection] = []
    while index < len(blocks) and (blocks[index].level or DOCUMENT_SECTION_LEVEL) > level:
        heading = blocks[index]
        child, index = _section_from(
            blocks,
            index + 1,
            title=heading.text,
            level=heading.level or TITLE_HEADING_LEVEL,
            heading_path=(*heading_path, heading.text),
        )
        children.append(child)
    section = HeadingSection(
        title=title,
        heading_path=heading_path,
        blocks=tuple(own_blocks),
        children=tuple(children),
    )
    return section, index


def heading_tree(conversion: ConversionResult, document_title: str) -> HeadingSection:
    section, _ = _section_from(
        _without_title_heading(conversion.blocks),
        0,
        title=document_title,
        level=DOCUMENT_SECTION_LEVEL,
        heading_path=(document_title,),
    )
    return section


def _subheading(title: str, depth: int) -> DocumentBlock:
    return DocumentBlock(
        kind="heading", text=title, level=min(UNIT_SUBHEADING_LEVEL + depth, MAXIMUM_HEADING_LEVEL)
    )


def _flattened_blocks(section: HeadingSection, depth: int = 0) -> tuple[DocumentBlock, ...]:
    flattened = list(section.blocks)
    for child in section.children:
        flattened.append(_subheading(child.title, depth))
        flattened.extend(_flattened_blocks(child, depth + 1))
    return tuple(flattened)


def _with_named_columns(block: DocumentBlock) -> DocumentBlock:
    if block.table is None or all(block.table.header):
        return block
    header = tuple(
        cell or f"Column {position}" for position, cell in enumerate(block.table.header, start=1)
    )
    table = TableData(header=header, rows=block.table.rows)
    return block.model_copy(update={"table": table, "text": render_table(table)})


def _row_ranges(block: DocumentBlock, max_rows: int) -> tuple[DocumentBlock, ...]:
    if block.table is None or len(block.table.rows) <= max_rows:
        return (block,)
    header = block.table.header
    row_chunks = (
        block.table.rows[start : start + max_rows]
        for start in range(0, len(block.table.rows), max_rows)
    )
    return tuple(
        DocumentBlock(kind="table", text=render_table(table), table=table)
        for table in (TableData(header=header, rows=rows) for rows in row_chunks)
    )


def _budget_groups(
    blocks: Sequence[DocumentBlock], config: HybridTopicComposerConfig
) -> list[list[DocumentBlock]]:
    groups: list[list[DocumentBlock]] = []
    group_characters = 0
    group_table_rows = 0
    for block in blocks:
        block_characters = len(render_block(block))
        block_table_rows = len(block.table.rows) if block.table else 0
        exceeds_budget = (
            group_characters + block_characters > config.max_unit_characters
            or group_table_rows + block_table_rows > config.max_table_rows_per_unit
        )
        if not groups or (groups[-1] and exceeds_budget):
            groups.append([])
            group_characters = 0
            group_table_rows = 0
        groups[-1].append(block)
        group_characters += block_characters
        group_table_rows += block_table_rows
    last_group_is_small = (
        len(groups) > 1 and len(render_blocks(groups[-1])) < config.min_unit_characters
    )
    if last_group_is_small:
        groups[-2].extend(groups.pop())
    return groups


def _unit(
    conversion: ConversionResult,
    document_title: str,
    *,
    title: str,
    heading_path: tuple[str, ...],
    blocks: Sequence[DocumentBlock],
) -> KnowledgeUnit:
    return KnowledgeUnit(
        key="",
        document=conversion.document,
        document_title=document_title,
        heading_path=heading_path,
        title=title,
        blocks=tuple(blocks),
        characters=len(render_blocks(blocks)),
    )


def _parts(
    conversion: ConversionResult,
    document_title: str,
    section: HeadingSection,
    config: HybridTopicComposerConfig,
) -> list[KnowledgeUnit]:
    expanded_blocks = [
        row_range
        for block in section.blocks
        for row_range in _row_ranges(_with_named_columns(block), config.max_table_rows_per_unit)
    ]
    groups = _budget_groups(expanded_blocks, config)
    has_several_parts = len(groups) > 1
    return [
        _unit(
            conversion,
            document_title,
            title=f"{section.title} (part {number})" if has_several_parts else section.title,
            heading_path=section.heading_path,
            blocks=group,
        )
        for number, group in enumerate(groups, start=1)
    ]


def _section_units(
    conversion: ConversionResult,
    document_title: str,
    section: HeadingSection,
    config: HybridTopicComposerConfig,
) -> list[KnowledgeUnit]:
    whole_section_blocks = [_with_named_columns(block) for block in _flattened_blocks(section)]
    fits_in_one_unit = len(render_blocks(whole_section_blocks)) <= config.max_unit_characters
    has_oversized_table = any(
        block.table is not None and len(block.table.rows) > config.max_table_rows_per_unit
        for block in whole_section_blocks
    )
    if fits_in_one_unit and not has_oversized_table:
        return [
            _unit(
                conversion,
                document_title,
                title=section.title,
                heading_path=section.heading_path,
                blocks=whole_section_blocks,
            )
        ]
    units = _parts(conversion, document_title, section, config) if section.blocks else []
    for child in section.children:
        units.extend(_section_units(conversion, document_title, child, config))
    return units


def _merged(first: KnowledgeUnit, second: KnowledgeUnit) -> KnowledgeUnit:
    blocks = (*first.blocks, _subheading(second.title, 0), *second.blocks)
    return first.model_copy(update={"blocks": blocks, "characters": len(render_blocks(blocks))})


def _with_small_units_merged(
    units: Sequence[KnowledgeUnit], config: HybridTopicComposerConfig
) -> list[KnowledgeUnit]:
    merged: list[KnowledgeUnit] = []
    waiting_for_next_sibling: KnowledgeUnit | None = None
    for unit in units:
        current = unit
        if waiting_for_next_sibling is not None:
            if waiting_for_next_sibling.parent_path == current.parent_path:
                current = _merged(waiting_for_next_sibling, current)
            else:
                merged.append(waiting_for_next_sibling)
            waiting_for_next_sibling = None
        is_small = current.characters < config.min_unit_characters
        can_join_previous = bool(merged) and merged[-1].parent_path == current.parent_path
        if is_small and can_join_previous:
            merged[-1] = _merged(merged[-1], current)
        elif is_small:
            waiting_for_next_sibling = current
        else:
            merged.append(current)
    if waiting_for_next_sibling is not None:
        merged.append(waiting_for_next_sibling)
    return merged


def segment_document(
    conversion: ConversionResult, config: HybridTopicComposerConfig
) -> tuple[KnowledgeUnit, ...]:
    document_title = document_title_of(conversion)
    section_units = _section_units(
        conversion, document_title, heading_tree(conversion, document_title), config
    )
    non_empty_units = [unit for unit in section_units if unit.blocks]
    key_prefix = conversion.document.sha256[:UNIT_KEY_DIGEST_LENGTH]
    return tuple(
        unit.model_copy(update={"key": f"{key_prefix}:{ordinal:04d}"})
        for ordinal, unit in enumerate(_with_small_units_merged(non_empty_units, config))
    )


def _documents_by_title(units: Sequence[KnowledgeUnit]) -> dict[str, set[str]]:
    documents_by_title: defaultdict[str, set[str]] = defaultdict(set)
    for unit in units:
        documents_by_title[unit.title.casefold()].add(unit.document.sha256)
    return documents_by_title


def qualify_titles(units: Sequence[KnowledgeUnit]) -> tuple[KnowledgeUnit, ...]:
    documents_by_title = _documents_by_title(units)
    qualified: list[KnowledgeUnit] = []
    for unit in units:
        folded_title = unit.title.casefold()
        is_ambiguous = folded_title in GENERIC_TITLES or len(documents_by_title[folded_title]) > 1
        needs_document_context = is_ambiguous and unit.title != unit.document_title
        qualified.append(
            unit.model_copy(update={"title": f"{unit.document_title}: {unit.title}"})
            if needs_document_context
            else unit
        )
    return tuple(qualified)
