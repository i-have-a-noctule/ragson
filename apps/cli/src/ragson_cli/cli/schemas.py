from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

SECRET_FIELD_KINDS = frozenset({"secret", "json_secret"})


class ConnectionDomain(StrEnum):
    PROVIDERS = "providers"
    INFRASTRUCTURE = "infrastructure"


class CliState(BaseModel):
    model_config = ConfigDict(frozen=True)

    web_url: str | None = None


class CredentialField(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    name: str
    kind: str
    required: bool

    @property
    def is_secret(self) -> bool:
        return self.kind in SECRET_FIELD_KINDS


class ConnectionType(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    type_name: str = Field(validation_alias="provider_type")
    display_name: str
    credential_fields: list[CredentialField] = Field(default_factory=list[CredentialField])


class InfrastructureConnectionType(ConnectionType):
    type_name: str = Field(validation_alias="infrastructure_type")


class ProviderTypeCatalog(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    types: list[ConnectionType]


class InfrastructureTypeCatalog(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    types: list[InfrastructureConnectionType]


class ConnectionCreated(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    connection_id: str
    display_name: str


class ConnectionTestOutcome(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    state: str
