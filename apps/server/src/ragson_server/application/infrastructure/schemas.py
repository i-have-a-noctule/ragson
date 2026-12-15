from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from pydantic import Field, SecretStr

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.application.connections.schemas import (
    DISPLAY_NAME_MAX_LENGTH,
    ConnectionDraft,
    ConnectionKey,
    ConnectionPatch,
    ConnectionView,
    CredentialFieldView,
)
from ragson_server.infrastructure.catalogs.schemas import InfrastructureKind, InfrastructureType

InfrastructureDefaultSource = Literal["user", "environment", "fallback", "none"]
DatabaseCopyState = Literal["running", "succeeded", "failed"]


@dataclass(frozen=True)
class ResolvedInfrastructureKey:
    vector_store: ConnectionKey
    graph_store: ConnectionKey | None
    lexical_store: ConnectionKey


class StoreProvenance(FrozenModel):
    kind: InfrastructureKind
    connection_id: str
    store_type: InfrastructureType
    display_name: str
    server_version: str | None = None


class InfrastructureDefault(FrozenModel):
    connection_id: str | None
    source: InfrastructureDefaultSource


class ActiveConnectionChange(FrozenModel):
    kind: InfrastructureKind
    previous_connection_id: str | None
    current_connection_id: str | None

    @property
    def changed(self) -> bool:
        return self.previous_connection_id != self.current_connection_id


class InfrastructureSideEffects(FrozenModel):
    reindexes_knowledge_bases: bool
    database_change: ActiveConnectionChange | None


class InfrastructureTypeView(FrozenModel):
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind
    display_name: str
    credential_fields: list[CredentialFieldView]
    environment_variables: list[str]
    documentation_url: str
    server_product: str
    minimum_server_version: str | None
    user_creatable: bool


class InfrastructureConnectionView(ConnectionView):
    infrastructure_type: InfrastructureType
    type_display_name: str
    kind: InfrastructureKind
    active: bool


class InfrastructureDefaultsView(FrozenModel):
    active: dict[InfrastructureKind, str | None]
    sources: dict[InfrastructureKind, InfrastructureDefaultSource]


class AppDataCopyCounts(FrozenModel):
    testsets_copied: int = 0
    experiments_copied: int = 0
    prompts_copied: int = 0
    evaluators_copied: int = 0
    judge_prompts_copied: int = 0
    chunk_contexts_copied: int = 0
    entity_extractions_copied: int = 0
    entity_graphs_copied: int = 0


class DatabaseCopyStatus(FrozenModel):
    source_connection_id: str
    target_connection_id: str
    state: DatabaseCopyState
    testsets_copied: int = 0
    experiments_copied: int = 0
    prompts_copied: int = 0
    evaluators_copied: int = 0
    judge_prompts_copied: int = 0
    chunk_contexts_copied: int = 0
    entity_extractions_copied: int = 0
    entity_graphs_copied: int = 0
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None


class InfrastructureChange(FrozenModel):
    defaults: InfrastructureDefaultsView
    reindex_started: bool
    database_copy_started: bool


class CreateInfrastructureConnectionRequest(FrozenModel):
    infrastructure_type: InfrastructureType
    display_name: str = Field(min_length=1, max_length=DISPLAY_NAME_MAX_LENGTH)
    settings: dict[str, str] = Field(default_factory=dict)
    secrets: dict[str, SecretStr] = Field(default_factory=dict)

    @property
    def draft(self) -> ConnectionDraft:
        return ConnectionDraft(
            connection_type=self.infrastructure_type.value,
            display_name=self.display_name,
            settings=self.settings,
            secrets=self.secrets,
        )


class UpdateInfrastructureConnectionRequest(FrozenModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=DISPLAY_NAME_MAX_LENGTH)
    settings: dict[str, str] | None = None
    secrets: dict[str, SecretStr | None] | None = None

    @property
    def patch(self) -> ConnectionPatch:
        return ConnectionPatch(
            display_name=self.display_name, settings=self.settings, secrets=self.secrets
        )


class UpdateInfrastructureDefaultsRequest(FrozenModel):
    active: dict[InfrastructureKind, str | None]
    copy_database_data: bool = False
