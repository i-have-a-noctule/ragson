from dataclasses import dataclass
from datetime import datetime

from pydantic import Field, SecretStr

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.connections.schemas import (
    ConnectionSource,
    ConnectionStatus,
    CredentialFieldKind,
)

DISPLAY_NAME_MAX_LENGTH = 80


@dataclass(frozen=True)
class ConnectionKey:
    connection_id: str
    revision: str


class SecretRotationReport(FrozenModel):
    rotated_connection_ids: tuple[str, ...] = ()
    failed_connection_ids: tuple[str, ...] = ()


class ConnectionDraft(FrozenModel):
    connection_type: str
    display_name: str
    enabled_capabilities: tuple[str, ...] = ()
    settings: dict[str, str] = Field(default_factory=dict)
    secrets: dict[str, SecretStr] = Field(default_factory=dict, repr=False)


class ConnectionPatch(FrozenModel):
    display_name: str | None = None
    enabled_capabilities: tuple[str, ...] | None = None
    settings: dict[str, str] | None = None
    secrets: dict[str, SecretStr | None] | None = Field(default=None, repr=False)

    @property
    def changes_credentials_or_capabilities(self) -> bool:
        return (
            self.enabled_capabilities is not None
            or self.settings is not None
            or self.secrets is not None
        )


class CredentialFieldView(FrozenModel):
    name: str
    label: str
    kind: CredentialFieldKind
    required: bool
    environment_variable: str | None
    placeholder: str | None


class ConnectionView(FrozenModel):
    connection_id: str
    display_name: str
    source: ConnectionSource
    editable: bool
    settings: dict[str, str]
    secret_hints: dict[str, str]
    status: ConnectionStatus
    created_at: datetime | None
    updated_at: datetime | None


class StoredSecrets(FrozenModel):
    secret_hints: dict[str, str]
    encrypted_secrets: bytes | None = Field(default=None, repr=False)
