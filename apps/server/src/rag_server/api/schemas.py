from typing import Generic, Literal, TypeVar

from rag_sdk.core.schemas import FrozenModel

TypeViewT = TypeVar("TypeViewT")


class HealthStatus(FrozenModel):
    status: Literal["ok", "degraded"]
    vector_store: bool
    database: bool
    graph_store: bool | None


class ConnectionCatalogResponse(FrozenModel, Generic[TypeViewT]):
    types: list[TypeViewT]
    secrets_storage_available: bool
    admin_token_configured: bool
