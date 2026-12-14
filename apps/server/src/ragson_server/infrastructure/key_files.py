import os
import tempfile
from collections.abc import Callable
from contextlib import suppress
from pathlib import Path

from ragson_server.infrastructure.errors import EmptyKeyFileError

KEY_DIRECTORY_MODE = 0o700
TEMPORARY_KEY_SUFFIX = ".tmp"


def _read_key(path: Path) -> bytes:
    key = path.read_bytes().strip()
    if not key:
        raise EmptyKeyFileError(path=path)
    return key


def read_existing_key(path: Path) -> bytes | None:
    if not path.exists():
        return None
    return _read_key(path)


def read_or_create_key(path: Path, *, generate: Callable[[], bytes]) -> bytes:
    if path.exists():
        return _read_key(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=KEY_DIRECTORY_MODE)
    file_descriptor, temporary_name = tempfile.mkstemp(
        dir=path.parent, prefix=f".{path.name}.", suffix=TEMPORARY_KEY_SUFFIX
    )
    temporary_path = Path(temporary_name)
    try:
        with os.fdopen(file_descriptor, "wb") as key_file:
            key_file.write(generate())
            key_file.flush()
            os.fsync(key_file.fileno())
        with suppress(FileExistsError):
            os.link(temporary_path, path)
    finally:
        temporary_path.unlink(missing_ok=True)
    return _read_key(path)
