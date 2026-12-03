from typing import Generic, Literal, TypeVar

from rag_sdk.core.schemas import FrozenModel
from rag_server.application.knowledge_bases.schemas import KnowledgeBaseSyncState

TypeViewT = TypeVar("TypeViewT")


class HealthStatus(FrozenModel):
    status: Literal["ok", "degraded"]
    vector_store: bool
    database: bool
    graph_store: bool | None
    knowledge_bases: KnowledgeBaseSyncState


class ConnectionCatalogResponse(FrozenModel, Generic[TypeViewT]):
    types: list[TypeViewT]
    secrets_storage_available: bool
    admin_token_configured: bool
