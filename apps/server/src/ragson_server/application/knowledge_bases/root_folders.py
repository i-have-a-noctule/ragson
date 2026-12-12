from collections.abc import Sequence
from pathlib import Path

HIDDEN_FOLDER_PREFIX = "."


def knowledge_base_root_folders(
    knowledge_bases_directory: Path, knowledge_base_ids: Sequence[str]
) -> tuple[str, ...]:
    """The routing targets: the visible top-level folders of each knowledge base's files."""
    root_folders = {
        folder.name
        for knowledge_base_id in knowledge_base_ids
        if (knowledge_bases_directory / knowledge_base_id).is_dir()
        for folder in (knowledge_bases_directory / knowledge_base_id).iterdir()
        if folder.is_dir() and not folder.name.startswith(HIDDEN_FOLDER_PREFIX)
    }
    return tuple(sorted(root_folders))
