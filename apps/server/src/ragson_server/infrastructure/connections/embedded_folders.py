import re
from pathlib import Path

from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError

EMBEDDED_STORES_DIRECTORY = Path("./data/stores")
EMBEDDED_FOLDER_FIELD = "folder"
FOLDER_NAME_PATTERN = re.compile(r"[a-z0-9][a-z0-9_-]{0,62}")


def validated_folder_name(folder: str) -> str:
    """A name, never a path, so an embedded store cannot leave the stores directory."""
    if FOLDER_NAME_PATTERN.fullmatch(folder) is None:
        raise InvalidConnectionConfigurationError(
            f"'{EMBEDDED_FOLDER_FIELD}' must be a name of 1 to 63 lowercase letters, digits, "
            "hyphens or underscores that starts with a letter or a digit"
        )
    return folder


def embedded_store_path(store_type: str, folder: str) -> Path:
    return EMBEDDED_STORES_DIRECTORY / store_type / validated_folder_name(folder)
