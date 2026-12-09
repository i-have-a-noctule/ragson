from typing import Literal

from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.common import ApiReadModel, ToolOutput

SECRET_FIELD_KINDS = frozenset({"secret", "json_secret"})


class CredentialFieldView(ApiReadModel):
    name: str
    kind: str
    required: bool


class ProviderTypeView(ApiReadModel):
    provider_type: str
    display_name: str
    credential_fields: list[CredentialFieldView] = Field(default_factory=list[CredentialFieldView])


class InfrastructureTypeView(ApiReadModel):
    infrastructure_type: str
    kind: str
    display_name: str
    credential_fields: list[CredentialFieldView] = Field(default_factory=list[CredentialFieldView])


class ProviderTypeCatalog(ApiReadModel):
    types: list[ProviderTypeView]


class InfrastructureTypeCatalog(ApiReadModel):
    types: list[InfrastructureTypeView]


class ConnectionStatusView(ApiReadModel):
    state: str


class ConnectionView(ApiReadModel):
    connection_id: str
    display_name: str
    status: ConnectionStatusView


class ProviderConnectionRow(ConnectionView):
    provider_type: str
    enabled_capabilities: list[str] = Field(default_factory=list[str])
    default_for_roles: list[str] = Field(default_factory=list[str])
    editable: bool


class InfrastructureConnectionRow(ConnectionView):
    infrastructure_type: str
    kind: str
    active: bool
    editable: bool


class ProviderConnectionListing(ToolOutput):
    connections: list[ProviderConnectionRow]
    urls: dict[str, str]


class InfrastructureConnectionListing(ToolOutput):
    connections: list[InfrastructureConnectionRow]
    urls: dict[str, str]


class ConnectionPreparation(ToolOutput):
    outcome: Literal["created", "needs_the_user"]
    connection: JsonValue = None
    command: str | None = None
    ui_url: str
    reason: str
    next_step: str


class StoreDefaultsChange(ToolOutput):
    defaults: JsonValue
    reindex_started: bool
    database_copy_started: bool
    store_chooser_urls: dict[str, str]
    next_step: str


class InfrastructureChangeView(ApiReadModel):
    defaults: JsonValue
    reindex_started: bool
    database_copy_started: bool
