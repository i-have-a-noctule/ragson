import posixpath
import re
from collections.abc import Sequence

from rag_sdk.authoring.asset_writer import INDEX_FILE_NAME
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    BundleLayout,
    ComposedIndex,
    ComposedIndexEntry,
    ComposedLogEntry,
    CompositionRequest,
    KnowledgeUnit,
    SourceCitation,
    TopicFolder,
)
from rag_sdk.authoring.slugs import unique_slugs
from rag_sdk.conversion.block_rendering import render_blocks
from rag_sdk.conversion.schemas import LIMITATION_MESSAGES, ConversionResult, ConversionStatus
from rag_sdk.knowledge.schemas import UPLOAD_RESOURCE_SCHEME

DOCUMENT_NOUN = "document"

RESERVED_CONCEPT_SLUGS = frozenset({"index", "log"})
HEADING_PATH_SEPARATOR = " \u203a "
LOCAL_MARKDOWN_LINK = re.compile(
    r"(?<!!)\[([^\]]*)\]\((?![a-z][a-z0-9+.-]*:)([^)\s]*\.md)(#[^)]*)?\)"
)
FAILED_CONVERSION_REASON = "could not be converted"


def without_local_markdown_links(markdown: str) -> str:
    return LOCAL_MARKDOWN_LINK.sub(r"\1", markdown)


def citations(
    knowledge_base_id: str, documents: Sequence[ConversionResult]
) -> dict[str, SourceCitation]:
    return {
        conversion.document.sha256: SourceCitation(
            id=f"src-{position}",
            resource=f"{UPLOAD_RESOURCE_SCHEME}{knowledge_base_id}/{conversion.document.file_name}",
            title=conversion.document.file_name,
        )
        for position, conversion in enumerate(documents, start=1)
    }


def relative_link(from_path: str, to_path: str) -> str:
    return posixpath.relpath(to_path, posixpath.dirname(from_path) or ".")


def concept_paths(folder: TopicFolder, titles: Sequence[str]) -> dict[int, str]:
    slugs = unique_slugs(
        [titles[index] for index in folder.unit_indices], reserved=RESERVED_CONCEPT_SLUGS
    )
    paths = {
        index: posixpath.join(folder.path, f"{slug}.md")
        for index, slug in zip(folder.unit_indices, slugs, strict=True)
    }
    for subfolder in folder.subfolders:
        paths.update(concept_paths(subfolder, titles))
    return paths


def concept_body(
    unit: KnowledgeUnit,
    *,
    title: str,
    own_path: str,
    sources: Sequence[SourceCitation],
    related: Sequence[tuple[str, str]],
) -> str:
    source_lines = [
        f"_Source: {HEADING_PATH_SEPARATOR.join((source.title, *unit.heading_path[1:]))}_"
        f"[^{source.id}]"
        if position == 0
        else f"_Also in: {source.title}_[^{source.id}]"
        for position, source in enumerate(sources)
    ]
    related_links = [
        f"- [{related_title}]({relative_link(own_path, related_path)})"
        for related_title, related_path in related
    ]
    related_section = ["## Related", "\n".join(related_links)] if related_links else []
    footnotes = "\n".join(f"[^{source.id}]: {source.title}" for source in sources)
    body = "\n\n".join(
        [
            f"# {title}",
            without_local_markdown_links(render_blocks(unit.blocks)),
            "\n".join(source_lines),
            *related_section,
            footnotes,
        ]
    )
    return f"{body}\n"


def bundle_indexes(
    folder: TopicFolder,
    *,
    titles: Sequence[str],
    paths: dict[int, str],
    descriptions_by_path: dict[str, str],
) -> tuple[ComposedIndex, ...]:
    index_path = posixpath.join(folder.path, INDEX_FILE_NAME)
    folder_entries = [
        ComposedIndexEntry(
            title=subfolder.title,
            link=relative_link(index_path, posixpath.join(subfolder.path, INDEX_FILE_NAME)),
            description=subfolder.description,
        )
        for subfolder in folder.subfolders
    ]
    concept_entries = [
        ComposedIndexEntry(
            title=titles[unit_index],
            link=relative_link(index_path, paths[unit_index]),
            description=descriptions_by_path[paths[unit_index]],
        )
        for unit_index in folder.unit_indices
    ]
    own_index = ComposedIndex(
        directory=folder.path,
        title=folder.title,
        body_intro=folder.description,
        entries=(*folder_entries, *concept_entries),
    )
    nested_indexes = tuple(
        nested
        for subfolder in folder.subfolders
        for nested in bundle_indexes(
            subfolder, titles=titles, paths=paths, descriptions_by_path=descriptions_by_path
        )
    )
    return (own_index, *nested_indexes)


def count_phrase(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def _skip_reason(conversion: ConversionResult) -> str:
    if conversion.limitation is not None:
        return LIMITATION_MESSAGES[conversion.limitation]
    return conversion.error or FAILED_CONVERSION_REASON


def bundle_log(
    request: CompositionRequest,
    *,
    composer: BundleComposerName,
    converted_documents: int,
    layout: BundleLayout,
) -> tuple[ComposedLogEntry, ...]:
    skipped_lines = [
        f"{conversion.document.file_name}: {_skip_reason(conversion)}"
        for conversion in request.documents
        if conversion.status is not ConversionStatus.CONVERTED
    ]
    lines = (
        f"Generated by {composer} from {count_phrase(converted_documents, DOCUMENT_NOUN)} "
        f"(layout: {layout}).",
        *skipped_lines,
    )
    today = request.generated_at.date()
    same_day = next((entry for entry in request.previous_log if entry.day == today), None)
    earlier_entries = tuple(entry for entry in request.previous_log if entry.day != today)
    todays_entry = ComposedLogEntry(
        day=today, lines=(*lines, *(same_day.lines if same_day else ()))
    )
    return tuple(
        sorted((todays_entry, *earlier_entries), key=lambda entry: entry.day, reverse=True)
    )
