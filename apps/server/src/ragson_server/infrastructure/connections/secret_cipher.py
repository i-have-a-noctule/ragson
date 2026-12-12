import json

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from pydantic import SecretStr

from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
)
from ragson_server.infrastructure.connections.schemas import CredentialFieldKind

MASKED_HINT_MINIMUM_LENGTH = 12
MASKED_HINT_PREFIX_LENGTH = 3
MASKED_HINT_SUFFIX_LENGTH = 4
UNREVEALED_SECRET_HINT = "set"
MASTER_KEY_SEPARATOR = ","


class SecretCipher:
    def __init__(self, fernet_keys: list[bytes]) -> None:
        self._multi_fernet = MultiFernet([Fernet(key) for key in fernet_keys])

    def encrypt(self, connection_id: str, secrets: dict[str, str]) -> bytes:
        payload = json.dumps(
            {"connection_id": connection_id, "secrets": secrets}, separators=(",", ":")
        )
        return self._multi_fernet.encrypt(payload.encode("utf-8"))

    def decrypt(self, connection_id: str, token: bytes) -> dict[str, str]:
        try:
            payload = json.loads(self._multi_fernet.decrypt(token))
        except (InvalidToken, ValueError) as error:
            raise SecretDecryptionError(f"cannot decrypt secrets for {connection_id}") from error
        belongs_to_connection = (
            isinstance(payload, dict) and payload.get("connection_id") == connection_id
        )
        if not belongs_to_connection:
            raise SecretDecryptionError(f"secrets do not belong to {connection_id}")
        return dict(payload["secrets"])

    def rotate(self, token: bytes) -> bytes:
        try:
            return self._multi_fernet.rotate(token)
        except InvalidToken as error:
            raise SecretDecryptionError(
                "cannot rotate secrets encrypted with an unknown key"
            ) from error


def build_secret_cipher(master_keys: SecretStr | None) -> SecretCipher | None:
    if master_keys is None:
        return None
    configured_keys = [
        key.strip()
        for key in master_keys.get_secret_value().split(MASTER_KEY_SEPARATOR)
        if key.strip()
    ]
    if not configured_keys:
        return None
    try:
        return SecretCipher([key.encode("ascii") for key in configured_keys])
    except ValueError:
        raise InvalidConnectionConfigurationError(
            "PROVIDER_SECRETS_MASTER_KEYS contains an invalid Fernet key"
        ) from None


def mask_secret(secret_value: str) -> str:
    if len(secret_value) < MASKED_HINT_MINIMUM_LENGTH:
        return UNREVEALED_SECRET_HINT
    return f"{secret_value[:MASKED_HINT_PREFIX_LENGTH]}…{secret_value[-MASKED_HINT_SUFFIX_LENGTH:]}"


def mask_json_secret(secret_value: str) -> str:
    try:
        parsed_secret = json.loads(secret_value)
    except ValueError:
        return UNREVEALED_SECRET_HINT
    client_email = parsed_secret.get("client_email") if isinstance(parsed_secret, dict) else None
    return client_email if isinstance(client_email, str) else UNREVEALED_SECRET_HINT


def secret_hint(kind: CredentialFieldKind, secret_value: str) -> str:
    if kind is CredentialFieldKind.JSON_SECRET:
        return mask_json_secret(secret_value)
    return mask_secret(secret_value)
