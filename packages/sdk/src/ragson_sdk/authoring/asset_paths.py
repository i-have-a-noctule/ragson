import posixpath
from collections.abc import Mapping
from pathlib import PurePath

from ragson_sdk.authoring.asset_writer import INDEX_FILE_NAME, LOG_FILE_NAME
from ragson_sdk.knowledge.assets import metadata_path_of

FIRST_DUPLICATE_SUFFIX = 2
RESERVED_FILE_NAMES = frozenset({INDEX_FILE_NAME, LOG_FILE_NAME})


def _numbered(file_name: str, number: int) -> str:
    path = PurePath(file_name)
    return f"{path.stem}-{number}{path.suffix}"


def _is_taken(asset_path: str, taken: set[str]) -> bool:
    return asset_path.casefold() in taken or metadata_path_of(asset_path).casefold() in taken


def asset_paths(folder_of: Mapping[str, str]) -> dict[str, str]:
    """Place each uploaded file (name -> folder) in its folder, keeping its name.

    A name taken in the folder (case-insensitive, the reserved index.md and log.md included)
    gets -2, -3 before its extension. A metadata file never lands on another file's name.
    """
    taken = {
        posixpath.join(folder, reserved).casefold()
        for folder in set(folder_of.values())
        for reserved in RESERVED_FILE_NAMES
    }
    paths: dict[str, str] = {}
    for file_name in sorted(folder_of, key=str.casefold):
        folder = folder_of[file_name]
        candidate = posixpath.join(folder, file_name)
        number = FIRST_DUPLICATE_SUFFIX
        while _is_taken(candidate, taken):
            candidate = posixpath.join(folder, _numbered(file_name, number))
            number += 1
        taken.update({candidate.casefold(), metadata_path_of(candidate).casefold()})
        paths[file_name] = candidate
    return paths
