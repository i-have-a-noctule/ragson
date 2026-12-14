import re
from collections.abc import Sequence
from pathlib import PurePath

from ragson_sdk.authoring.schemas import FileForComposition
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown

MAX_DESCRIPTION_CHARACTERS = 200
SENTENCE_BOUNDARY = re.compile(r"(?<=[.!?])\s")
MARKDOWN_IMAGE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
MARKDOWN_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
MARKDOWN_EMPHASIS = re.compile(r"(\*{1,3}|_{1,3}|~~)(\S(?:.*?\S)?)\1")
INLINE_CODE = re.compile(r"`([^`]*)`")
WHITESPACE = re.compile(r"\s+")
ELLIPSIS = "…"
FILE_NAME_WORD_SEPARATORS = re.compile(r"[-_\s]+")
FALLBACK_FOLDER_DESCRIPTION = "Files grouped by topic."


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


def title_of_file(file: FileForComposition) -> str:
    if file.title and file.title.strip():
        return file.title.strip()
    spoken_stem = FILE_NAME_WORD_SEPARATORS.sub(" ", PurePath(file.file_name).stem).strip()
    return f"{spoken_stem[:1].upper()}{spoken_stem[1:]}" or file.file_name


def describe_file(file: FileForComposition) -> str:
    first_paragraph = next(
        (
            plain_text(block.text)
            for block in blocks_from_markdown(file.text)
            if block.kind == "paragraph"
        ),
        "",
    )
    first_sentence = SENTENCE_BOUNDARY.split(first_paragraph, maxsplit=1)[0]
    if not first_sentence:
        return f"The file {file.file_name}."
    return _truncated_at_word(first_sentence, MAX_DESCRIPTION_CHARACTERS)


def spoken_list(terms: Sequence[str]) -> str:
    if len(terms) == 1:
        return terms[0]
    return f"{', '.join(terms[:-1])} and {terms[-1]}"


def describe_folder(terms: Sequence[str]) -> str:
    if not terms:
        return FALLBACK_FOLDER_DESCRIPTION
    return f"Files about {spoken_list(terms)}."
