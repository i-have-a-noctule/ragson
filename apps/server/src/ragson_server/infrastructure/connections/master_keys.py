from pathlib import Path

from cryptography.fernet import Fernet
from pydantic import SecretStr

from ragson_server.infrastructure.connections.secret_cipher import MASTER_KEY_SEPARATOR
from ragson_server.infrastructure.key_files import read_existing_key, read_or_create_key
from ragson_server.logging_config import get_logger

MASTER_KEY_FILE_NAME = "secrets-master.key"
KEY_FILE_ENCODING = "ascii"

logger = get_logger(__name__)


def _configured_keys(configured: SecretStr | None) -> list[str]:
    if configured is None:
        return []
    stripped_keys = (
        key.strip() for key in configured.get_secret_value().split(MASTER_KEY_SEPARATOR)
    )
    return [key for key in stripped_keys if key]


def _file_key(key_file: Path, *, create_when_missing: bool) -> bytes | None:
    try:
        if create_when_missing:
            return read_or_create_key(key_file, generate=Fernet.generate_key)
        return read_existing_key(key_file)
    except OSError as error:
        logger.warning("master_key_file_unavailable", path=str(key_file), error=str(error))
        return None


def resolve_master_keys(*, configured: SecretStr | None, key_file: Path) -> SecretStr | None:
    configured_keys = _configured_keys(configured)
    file_key = _file_key(key_file, create_when_missing=not configured_keys)
    file_keys = [file_key.decode(KEY_FILE_ENCODING)] if file_key else []
    master_keys = [*configured_keys, *file_keys]
    if not master_keys:
        return None
    return SecretStr(MASTER_KEY_SEPARATOR.join(master_keys))
