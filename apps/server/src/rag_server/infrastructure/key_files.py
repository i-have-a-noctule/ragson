import os
from collections.abc import Callable
from pathlib import Path

KEY_DIRECTORY_MODE = 0o700
KEY_FILE_MODE = 0o600
NEW_FILE_FLAGS = os.O_CREAT | os.O_EXCL | os.O_WRONLY


def read_existing_key(path: Path) -> bytes | None:
    if not path.exists():
        return None
    return path.read_bytes().strip()


def read_or_create_key(path: Path, *, generate: Callable[[], bytes]) -> bytes:
    path.parent.mkdir(parents=True, exist_ok=True, mode=KEY_DIRECTORY_MODE)
    try:
        file_descriptor = os.open(path, NEW_FILE_FLAGS, KEY_FILE_MODE)
    except FileExistsError:
        return path.read_bytes().strip()
    generated_key = generate()
    with os.fdopen(file_descriptor, "wb") as key_file:
        key_file.write(generated_key)
    return generated_key
