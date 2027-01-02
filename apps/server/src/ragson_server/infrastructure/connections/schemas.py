from datetime import datetime
from enum import StrEnum
from typing import TypeVar

from pydantic import BaseModel, ConfigDict, Field, SecretStr

from ragson_sdk.core.schemas import FrozenModel

STATIC_REVISION = "static"
USER_CONNECTION_PREFIX = "usr_"
ENVIRONMENT_CONNECTION_PREFIX = "env:"
BUILTIN_CONNECTION_PREFIX = "builtin:"


class ConnectionDomain(StrEnum):
    PROVIDER = "provider"
    INFRASTRUCTURE = "infrastructure"


class ConnectionSource(StrEnum):
    ENVIRONMENT = "environment"
    USER = "user"
    BUILTIN = "builtin"


class ConnectionState(StrEnum):
    UNVERIFIED = "unverified"
    OK = "ok"
    DEGRADED = "degraded"
    FAILING = "failing"
    LOCKED = "locked"
    UNSUPPORTED = "unsupported"


class CredentialFieldKind(StrEnum):
    TEXT = "text"
    SECRET = "secret"
    URL = "url"
    JSON_SECRET = "json_secret"
    MODEL_LIST = "model_list"
    MODEL_PRICES = "model_prices"


SECRET_FIELD_KINDS = frozenset({CredentialFieldKind.SECRET, CredentialFieldKind.JSON_SECRET})


class CredentialFieldSpec(FrozenModel):
    name: str
    label: str
    kind: CredentialFieldKind
    required: bool
    environment_variable: str | None
    fallback_environment_variables: tuple[str, ...] = ()
    placeholder: str | None = None

    @property
    def is_secret(self) -> bool:
        return self.kind in SECRET_FIELD_KINDS


class ConnectionTypeSpec(FrozenModel):
    display_name: str
    credential_fields: tuple[CredentialFieldSpec, ...]
    environment_activation_variable_sets: tuple[tuple[str, ...], ...]
    documentation_url: str

    def credential_field(self, field_name: str) -> CredentialFieldSpec | None:
        return next(
            (field_spec for field_spec in self.credential_fields if field_spec.name == field_name),
            None,
        )


class StoredConnection(FrozenModel):
    connection_id: str
    connection_domain: ConnectionDomain
    connection_type: str
    display_name: str
    enabled_capabilities: tuple[str, ...] = ()
    settings: dict[str, str]
    secret_hints: dict[str, str]
    encrypted_secrets: bytes | None = Field(default=None, repr=False)
    created_at: datetime
    updated_at: datetime

    @property
    def revision(self) -> str:
        return self.updated_at.isoformat()


class DiscoveredConnection(FrozenModel):
    connection_id: str
    connection_type: str
    display_name: str
    source: ConnectionSource
    settings: dict[str, str] = Field(default_factory=dict)
    secret_values: dict[str, SecretStr] = Field(default_factory=dict, repr=False)
    secret_hints: dict[str, str] = Field(default_factory=dict)


class ConnectionFailureCause(StrEnum):
    KEY_REJECTED = "key_rejected"
    UNKNOWN_MODEL = "unknown_model"
    WRONG_URL = "wrong_url"
    UNREACHABLE = "unreachable"
    TIMEOUT = "timeout"
    RATE_LIMITED = "rate_limited"
    SIGN_IN_EXPIRED = "sign_in_expired"
    PLAN_LIMIT_REACHED = "plan_limit_reached"


class ConnectionCheck(FrozenModel):
    check_name: str
    succeeded: bool
    model: str | None = None
    latency_ms: float | None = None
    error: str | None = None
    failure_cause: ConnectionFailureCause | None = None
    answer: str | None = None


class ConnectionStatus(FrozenModel):
    state: ConnectionState
    checked_at: datetime | None = None
    checks: tuple[ConnectionCheck, ...] = ()


class ConnectionDefault(FrozenModel):
    slot: str
    connection_id: str
    model: str | None = None


class TypedConnection(FrozenModel):
    connection_id: str
    display_name: str
    source: ConnectionSource
    settings: dict[str, str] = Field(default_factory=dict)
    secret_hints: dict[str, str] = Field(default_factory=dict)
    revision: str = STATIC_REVISION
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @property
    def editable(self) -> bool:
        return self.source is ConnectionSource.USER


ConnectionT = TypeVar("ConnectionT", bound=TypedConnection)


class ConnectionCredentials[ConnectionT: TypedConnection](FrozenModel):
    connection: ConnectionT
    secret_values: dict[str, SecretStr] = Field(default_factory=dict, repr=False)

    def secret(self, field_name: str) -> str | None:
        secret_value = self.secret_values.get(field_name)
        return secret_value.get_secret_value() if secret_value is not None else None

    def value(self, field_name: str) -> str | None:
        secret_value = self.secret(field_name)
        if secret_value is not None:
            return secret_value
        return self.connection.settings.get(field_name)

    @property
    def plain_secret_values(self) -> tuple[str, ...]:
        return tuple(secret.get_secret_value() for secret in self.secret_values.values())


class LegacyMigrationReport(FrozenModel):
    connections_migrated: int = 0
    statuses_migrated: int = 0
    defaults_migrated: int = 0


class OpenRouterModelInfo(FrozenModel):
    model_id: str
    input_cost_per_million_tokens: float | None
    output_cost_per_million_tokens: float | None
    intelligence_index: float | None
    output_modalities: tuple[str, ...] = ()


class VercelAIGatewayCatalogEntry(FrozenModel):
    model_id: str
    model_type: str | None
    context_window_tokens: int | None
    input_cost_per_million_tokens: float | None
    output_cost_per_million_tokens: float | None
    supports_tool_calling: bool | None


class VercelAIGatewayListedPricing(BaseModel):
    model_config = ConfigDict(frozen=True)

    input: str | None = None
    output: str | None = None


class VercelAIGatewayListedModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    type: str | None = None
    context_window: int | None = None
    tags: tuple[str, ...] | None = None
    pricing: VercelAIGatewayListedPricing | None = None


class VercelAIGatewayModelListResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[VercelAIGatewayListedModel, ...]
