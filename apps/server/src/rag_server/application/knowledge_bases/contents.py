from pathlib import Path

from rag_server.application.knowledge_base_drafts.bundle_import import (
    MARKDOWN_SUFFIX,
    TEXT_ENCODING,
    imported_bundle_tree,
)
from rag_server.application.knowledge_base_drafts.schemas import DraftFileContent, DraftTreeEntry
from rag_server.application.knowledge_bases.errors import UnknownKnowledgeBaseFileError
from rag_server.application.knowledge_bases.service import ensure_knowledge_base_exists
from rag_server.config import Settings

NULL_CHARACTER = "\x00"


def _bundle_root(knowledge_base_id: str, settings: Settings) -> Path:
    return settings.knowledge_bases_directory / knowledge_base_id


def knowledge_base_tree(knowledge_base_id: str, settings: Settings) -> list[DraftTreeEntry]:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return imported_bundle_tree(knowledge_base_id, _bundle_root(knowledge_base_id, settings))


def read_knowledge_base_file(
    knowledge_base_id: str, file_path: str, settings: Settings
) -> DraftFileContent:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    if NULL_CHARACTER in file_path:
        raise UnknownKnowledgeBaseFileError(
            knowledge_base_id=knowledge_base_id, file_path=file_path
        )
    bundle_root = _bundle_root(knowledge_base_id, settings).resolve()
    requested_file = (bundle_root / file_path).resolve()
    is_previewable = (
        requested_file.is_relative_to(bundle_root)
        and requested_file.suffix == MARKDOWN_SUFFIX
        and requested_file.is_file()
    )
    if not is_previewable:
        raise UnknownKnowledgeBaseFileError(
            knowledge_base_id=knowledge_base_id, file_path=file_path
        )
    return DraftFileContent(
        path=requested_file.relative_to(bundle_root).as_posix(),
        content=requested_file.read_text(encoding=TEXT_ENCODING),
    )
