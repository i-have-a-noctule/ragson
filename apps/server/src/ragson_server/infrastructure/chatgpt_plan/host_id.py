from pathlib import Path
from uuid import uuid4

from ragson_server.infrastructure.key_files import read_or_create_key

HOST_ID_FILE_NAME = "chatgpt-host-id"


def _new_host_id() -> bytes:
    return uuid4().urn.encode()


def chatgpt_host_id(auth_directory: Path) -> str:
    """The name of this installation at OpenAI, the same for each sign-in."""
    return read_or_create_key(auth_directory / HOST_ID_FILE_NAME, generate=_new_host_id).decode()
