import re
from pathlib import Path

from ragson_sdk.authoring.asset_writer import INDEX_FILE_NAME, LOG_FILE_NAME, LOG_TITLE
from ragson_sdk.authoring.schemas import ConceptType
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.knowledge.assets import parse_path_of
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import PARSE_CACHE_DIRECTORY, ConceptDoc, KnowledgeBaseSource
from ragson_server.application.knowledge_base_drafts.schemas import DraftTreeEntry

MARKDOWN_SUFFIX = ".md"
TEXT_ENCODING = "utf-8"
HIDDEN_PATH_PREFIX = "."
PATH_SEPARATOR = "/"
FIRST_HEADING = re.compile(r"^#\s+(.+)$", re.MULTILINE)
CONCEPT_TYPES = frozenset(concept_type.value for concept_type in ConceptType)


def _first_heading(markdown_path: Path, fallback: str) -> str:
    match = FIRST_HEADING.search(markdown_path.read_text(encoding=TEXT_ENCODING))
    return match.group(1).strip() if match else fallback


def _concept_type(concept: ConceptDoc) -> ConceptType | None:
    return ConceptType(concept.concept_type) if concept.concept_type in CONCEPT_TYPES else None


def _document_format(asset_path: str) -> DocumentFormat | None:
    try:
        return detect_document_format(asset_path)
    except UnsupportedDocumentFormatError:
        return None


def _asset_entry(concept: ConceptDoc, asset_path: str, bundle_root: Path) -> DraftTreeEntry:
    return DraftTreeEntry(
        path=asset_path,
        kind="asset",
        title=concept.title,
        concept_type=_concept_type(concept),
        format=_document_format(asset_path),
        size_bytes=(bundle_root / asset_path).stat().st_size,
        parsed=(bundle_root / parse_path_of(asset_path)).is_file(),
        characters=len(concept.body),
    )


def _is_hidden(relative_path: str) -> bool:
    return any(part.startswith(HIDDEN_PATH_PREFIX) for part in relative_path.split(PATH_SEPARATOR))


def bundle_tree(knowledge_base_id: str, bundle_root: Path) -> list[DraftTreeEntry]:
    """One entry per original (its metadata file folded in), concept, folder index and the log."""
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=bundle_root)
    )
    concepts_by_path = {concept.path: concept for concept in bundle.concepts}
    entries: list[DraftTreeEntry] = []
    for markdown_path in sorted(bundle_root.rglob(f"*{MARKDOWN_SUFFIX}")):
        relative_path = markdown_path.relative_to(bundle_root).as_posix()
        if _is_hidden(relative_path) or relative_path.startswith(PARSE_CACHE_DIRECTORY):
            continue
        concept = concepts_by_path.get(relative_path)
        if relative_path == LOG_FILE_NAME:
            characters = len(markdown_path.read_text(encoding=TEXT_ENCODING))
            entries.append(
                DraftTreeEntry(
                    path=relative_path, kind="log", title=LOG_TITLE, characters=characters
                )
            )
        elif concept is not None and concept.asset_path is not None:
            entries.append(_asset_entry(concept, concept.asset_path, bundle_root))
        elif concept is not None:
            entries.append(
                DraftTreeEntry(
                    path=relative_path,
                    kind="concept",
                    title=concept.title,
                    concept_type=_concept_type(concept),
                    characters=len(markdown_path.read_text(encoding=TEXT_ENCODING)),
                )
            )
        elif markdown_path.name == INDEX_FILE_NAME:
            entries.append(
                DraftTreeEntry(
                    path=relative_path,
                    kind="index",
                    title=_first_heading(
                        markdown_path, markdown_path.parent.name or knowledge_base_id
                    ),
                    characters=len(markdown_path.read_text(encoding=TEXT_ENCODING)),
                )
            )
    return entries
