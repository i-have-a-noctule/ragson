from pathlib import Path

from ragson_server.application.knowledge_base_drafts.bundle_files import (
    original_file,
    read_bundle_file,
)
from ragson_server.application.knowledge_base_drafts.bundle_tree import bundle_tree
from ragson_server.application.knowledge_base_drafts.schemas import DraftFileContent, DraftTreeEntry
from ragson_server.application.knowledge_bases.errors import UnknownKnowledgeBaseFileError
from ragson_server.application.knowledge_bases.service import ensure_knowledge_base_exists
from ragson_server.config import Settings


def _bundle_root(knowledge_base_id: str, settings: Settings) -> Path:
    return settings.knowledge_bases_directory / knowledge_base_id


def knowledge_base_tree(knowledge_base_id: str, settings: Settings) -> list[DraftTreeEntry]:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return bundle_tree(knowledge_base_id, _bundle_root(knowledge_base_id, settings))


def read_knowledge_base_file(
    knowledge_base_id: str, file_path: str, settings: Settings
) -> DraftFileContent:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    file_content = read_bundle_file(_bundle_root(knowledge_base_id, settings), file_path)
    if file_content is None:
        raise UnknownKnowledgeBaseFileError(
            knowledge_base_id=knowledge_base_id, file_path=file_path
        )
    return file_content


def knowledge_base_original(knowledge_base_id: str, file_path: str, settings: Settings) -> Path:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return original_file(_bundle_root(knowledge_base_id, settings), file_path)
