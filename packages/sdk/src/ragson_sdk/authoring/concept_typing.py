import re
from collections.abc import Sequence

from ragson_sdk.authoring.schemas import ConceptType, FileForComposition
from ragson_sdk.conversion.block_rendering import render_block
from ragson_sdk.conversion.formats import TABULAR_FORMATS
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown
from ragson_sdk.conversion.schemas import DocumentBlock

REFERENCE_TABLE_SHARE = 0.5
MINIMUM_GUIDE_STEPS = 3
GUIDE_TITLE_PREFIXES = ("how to", "cómo", "como")
FIRST_WORD = re.compile(r"[^\W\d_]+")
IMPERATIVE_VERBS = frozenset(
    {
        "add",
        "check",
        "choose",
        "click",
        "configure",
        "copy",
        "create",
        "delete",
        "download",
        "enable",
        "enter",
        "fill",
        "go",
        "install",
        "log",
        "open",
        "press",
        "remove",
        "restart",
        "run",
        "save",
        "select",
        "set",
        "sign",
        "start",
        "type",
        "update",
        "upload",
        "verify",
        "abre",
        "agrega",
        "añade",
        "busca",
        "copia",
        "configura",
        "crea",
        "descarga",
        "elige",
        "ejecuta",
        "elimina",
        "escribe",
        "guarda",
        "haz",
        "ingresa",
        "inicia",
        "instala",
        "presiona",
        "revisa",
        "selecciona",
        "sube",
        "verifica",
    }
)


def _starts_with_imperative(item: str) -> bool:
    first_word = FIRST_WORD.search(item)
    return first_word is not None and first_word.group(0).casefold() in IMPERATIVE_VERBS


def _table_share(blocks: Sequence[DocumentBlock]) -> float:
    characters = sum(len(render_block(block)) for block in blocks)
    if characters == 0:
        return 0.0
    table_characters = sum(len(render_block(block)) for block in blocks if block.kind == "table")
    return table_characters / characters


def _is_step_by_step(blocks: Sequence[DocumentBlock], title: str) -> bool:
    list_blocks = [block for block in blocks if block.kind == "list"]
    has_ordered_steps = any(
        block.ordered and len(block.items) >= MINIMUM_GUIDE_STEPS for block in list_blocks
    )
    imperative_items = sum(
        _starts_with_imperative(item) for block in list_blocks for item in block.items
    )
    has_how_to_title = title.casefold().startswith(GUIDE_TITLE_PREFIXES)
    return has_ordered_steps or imperative_items >= MINIMUM_GUIDE_STEPS or has_how_to_title


def concept_type_of_file(file: FileForComposition, title: str) -> ConceptType:
    if file.document.format in TABULAR_FORMATS:
        return ConceptType.REFERENCE
    blocks = blocks_from_markdown(file.text)
    if _table_share(blocks) >= REFERENCE_TABLE_SHARE:
        return ConceptType.REFERENCE
    if _is_step_by_step(blocks, title):
        return ConceptType.GUIDE
    return ConceptType.CONCEPT
