import re
from collections.abc import Sequence

from rag_sdk.authoring.schemas import KnowledgeUnit

MAX_DESCRIPTION_CHARACTERS = 200
SENTENCE_BOUNDARY = re.compile(r"(?<=[.!?])\s")
MARKDOWN_IMAGE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
MARKDOWN_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
MARKDOWN_EMPHASIS = re.compile(r"(\*{1,3}|_{1,3}|~~)(\S(?:.*?\S)?)\1")
INLINE_CODE = re.compile(r"`([^`]*)`")
WHITESPACE = re.compile(r"\s+")
ELLIPSIS = "…"
FALLBACK_FOLDER_DESCRIPTION = "Concepts grouped by topic."


def plain_text(markdown: str) -> str:
    without_images = MARKDOWN_IMAGE.sub(r"\1", markdown)
    without_links = MARKDOWN_LINK.sub(r"\1", without_images)
    without_code = INLINE_CODE.sub(r"\1", without_links)
    without_emphasis = MARKDOWN_EMPHASIS.sub(r"\2", without_code)
    return WHITESPACE.sub(" ", without_emphasis).strip()


def _truncated_at_word(text: str, max_characters: int) -> str:
    if len(text) <= max_characters:
        return text
    cut = text[: max_characters - len(ELLIPSIS)].rsplit(" ", 1)[0]
    return f"{cut.rstrip(',;:')}{ELLIPSIS}"


def describe_unit(unit: KnowledgeUnit) -> str:
    first_paragraph = next(
        (plain_text(block.text) for block in unit.blocks if block.kind == "paragraph"), ""
    )
    first_sentence = SENTENCE_BOUNDARY.split(first_paragraph, maxsplit=1)[0]
    if not first_sentence:
        return f'Section "{unit.title}" of {unit.document_title}.'
    return _truncated_at_word(first_sentence, MAX_DESCRIPTION_CHARACTERS)


def spoken_list(terms: Sequence[str]) -> str:
    if len(terms) == 1:
        return terms[0]
    return f"{', '.join(terms[:-1])} and {terms[-1]}"


def describe_folder(terms: Sequence[str]) -> str:
    if not terms:
        return FALLBACK_FOLDER_DESCRIPTION
    return f"Concepts about {spoken_list(terms)}."
