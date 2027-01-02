from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, SecretStr

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.strategies.schemas import (
    DEFAULT_AGENT_TURN_TEMPERATURE,
    DEFAULT_ANSWER_TEMPERATURE,
    DEFAULT_ENRICHMENT_TEMPERATURE,
    DEFAULT_JUDGE_TEMPERATURE,
    MAXIMUM_TEMPERATURE,
    ProviderProvenance,
)
from ragson_server.application.connections.schemas import (
    DISPLAY_NAME_MAX_LENGTH,
    ConnectionDraft,
    ConnectionKey,
    ConnectionPatch,
    ConnectionView,
    CredentialFieldView,
)
from ragson_server.application.providers.role_schemas import ProviderRole, ProviderSelection
from ragson_server.config import MAXIMUM_PROVIDER_ATTEMPTS
from ragson_server.infrastructure.catalogs.schemas import (
    LocalModelHardware,
    ModelBenchmark,
    ProviderCapability,
    ProviderType,
)
from ragson_server.infrastructure.connections.schemas import (
    OpenRouterModelInfo,
    VercelAIGatewayCatalogEntry,
)
from ragson_server.infrastructure.local_models.schemas import LocalModelState

RoleDefaultSource = Literal["user", "environment", "fallback", "broken", "none"]
ModelOptionSource = Literal["catalog", "live", "local", "configured"]


@dataclass(frozen=True)
class ResolvedRoleKey(ConnectionKey):
    model: str
    via_fallback: bool = False


@dataclass(frozen=True)
class ResolvedProvidersKey:
    llm: ResolvedRoleKey
    judge_llm: ResolvedRoleKey
    enrichment_llm: ResolvedRoleKey
    embedding: ResolvedRoleKey
    rerank: ResolvedRoleKey | None
    decision: ResolvedRoleKey | None
    # The decision model itself when the contender and the defaults name none.
    routing_decision: ResolvedRoleKey | None = None
    rerank_decision: ResolvedRoleKey | None = None


@dataclass(frozen=True)
class ResolvedProviders:
    key: ResolvedProvidersKey
    provenance: tuple[ProviderProvenance, ...]


class RoleDefault(FrozenModel):
    selection: ProviderSelection | None
    source: RoleDefaultSource


class RoleSettings(FrozenModel):
    connection_id: str | None
    model: str | None


class SubscriptionView(FrozenModel):
    name: str
    usage_url: str
    usage_rule: str | None
    usage_rule_url: str | None
    overage_note: str | None


class ProviderTypeView(FrozenModel):
    provider_type: ProviderType
    display_name: str
    capabilities: list[ProviderCapability]
    user_selectable_capabilities: bool
    credential_fields: list[CredentialFieldView]
    environment_variables: list[str]
    supports_live_model_listing: bool
    signs_in_with_browser: bool
    subscription: SubscriptionView | None
    documentation_url: str


class ProviderConnectionView(ConnectionView):
    provider_type: ProviderType
    provider_display_name: str
    capabilities: list[ProviderCapability]
    enabled_capabilities: list[ProviderCapability]
    default_for_roles: list[ProviderRole]


class ProviderModelOption(FrozenModel):
    model: str
    capability: ProviderCapability
    source: ModelOptionSource
    context_window_tokens: int | None = None
    input_cost_per_million_tokens: float | None = None
    output_cost_per_million_tokens: float | None = None
    supports_tool_calling: bool | None = None
    trains_on_data: bool | None = None
    downloaded: bool | None = None
    benchmark: ModelBenchmark | None = None
    cost_per_thousand_queries: float | None = None
    hardware: LocalModelHardware | None = None


class OpenRouterCatalog(FrozenModel):
    models: dict[str, OpenRouterModelInfo] = Field(default_factory=dict)
    retrieved_on: date | None = None


class VercelAIGatewayCatalog(FrozenModel):
    models: dict[str, VercelAIGatewayCatalogEntry] = Field(default_factory=dict)
    retrieved_on: date | None = None


class ModelVerificationStatus(StrEnum):
    VERIFIED = "verified"
    NOT_FOUND = "not_found"
    UNVERIFIED = "unverified"


class ModelVerification(FrozenModel):
    status: ModelVerificationStatus
    reason: str | None = None


class RoleDefaultsView(FrozenModel):
    defaults: dict[ProviderRole, ProviderSelection | None]
    sources: dict[ProviderRole, RoleDefaultSource]
    verifications: dict[ProviderRole, ModelVerification] = Field(default_factory=dict)


class LocalModelDownload(BaseModel):
    model_id: str
    capability: ProviderCapability
    state: LocalModelState
    downloaded_bytes: int | None = None
    total_bytes: int | None = None
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None


class CreateProviderConnectionRequest(FrozenModel):
    provider_type: ProviderType
    display_name: str = Field(min_length=1, max_length=DISPLAY_NAME_MAX_LENGTH)
    enabled_capabilities: list[ProviderCapability] = Field(min_length=1)
    settings: dict[str, str] = Field(default_factory=dict)
    secrets: dict[str, SecretStr] = Field(default_factory=dict)

    @property
    def draft(self) -> ConnectionDraft:
        return ConnectionDraft(
            connection_type=self.provider_type.value,
            display_name=self.display_name,
            enabled_capabilities=tuple(
                capability.value for capability in self.enabled_capabilities
            ),
            settings=self.settings,
            secrets=self.secrets,
        )


class UpdateProviderConnectionRequest(FrozenModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=DISPLAY_NAME_MAX_LENGTH)
    enabled_capabilities: list[ProviderCapability] | None = Field(default=None, min_length=1)
    settings: dict[str, str] | None = None
    secrets: dict[str, SecretStr | None] | None = None

    @property
    def patch(self) -> ConnectionPatch:
        return ConnectionPatch(
            display_name=self.display_name,
            enabled_capabilities=(
                tuple(capability.value for capability in self.enabled_capabilities)
                if self.enabled_capabilities is not None
                else None
            ),
            settings=self.settings,
            secrets=self.secrets,
        )


class DraftConnectionTestRequest(CreateProviderConnectionRequest):
    edited_connection_id: str | None = None


class ConnectionTestRequest(FrozenModel):
    models: dict[ProviderCapability, str] = Field(default_factory=dict)


class UpdateRoleDefaultsRequest(FrozenModel):
    defaults: dict[ProviderRole, ProviderSelection | None]


class ModelCallSettings(FrozenModel):
    attempts_per_call: int
    default_attempts_per_call: int
    maximum_attempts_per_call: int = MAXIMUM_PROVIDER_ATTEMPTS


class ModelCallSettingsUpdate(FrozenModel):
    attempts_per_call: int = Field(ge=1, le=MAXIMUM_PROVIDER_ATTEMPTS)


class DefaultTemperatures(FrozenModel):
    """The temperature of each model step that a contender does not set itself."""

    answer_temperature: float = Field(
        default=DEFAULT_ANSWER_TEMPERATURE, ge=0, le=MAXIMUM_TEMPERATURE
    )
    agent_turn_temperature: float = Field(
        default=DEFAULT_AGENT_TURN_TEMPERATURE, ge=0, le=MAXIMUM_TEMPERATURE
    )
    enrichment_temperature: float = Field(
        default=DEFAULT_ENRICHMENT_TEMPERATURE, ge=0, le=MAXIMUM_TEMPERATURE
    )
    judge_temperature: float = Field(
        default=DEFAULT_JUDGE_TEMPERATURE, ge=0, le=MAXIMUM_TEMPERATURE
    )
