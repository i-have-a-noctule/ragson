from typing import Annotated, Literal, TypeVar

from pydantic import AfterValidator, Field

from rag_sdk.core.schemas import FrozenModel
from rag_server.application.knowledge_bases.schemas import KnowledgeBaseSyncState

TypeViewT = TypeVar("TypeViewT")


def _without_duplicates(record_ids: list[str]) -> list[str]:
    if len(set(record_ids)) != len(record_ids):
        raise ValueError("ids must be unique")
    return record_ids


BatchDeleteIds = Annotated[
    list[Annotated[str, Field(min_length=1)]],
    Field(min_length=1),
    AfterValidator(_without_duplicates),
]


class HealthStatus(FrozenModel):
    status: Literal["ok", "degraded"]
    vector_store: bool
    database: bool
    graph_store: bool | None
    knowledge_bases: KnowledgeBaseSyncState


class ConnectionCatalogResponse[TypeViewT](FrozenModel):
    types: list[TypeViewT]
    secrets_storage_available: bool
    admin_token_configured: bool


class BatchDeleteFailure(FrozenModel):
    id: str
    detail: str


class BatchDeleteResult(FrozenModel):
    deleted: list[str]
    failures: list[BatchDeleteFailure]


class ConnectionBatchDeleteRequest(FrozenModel):
    connection_ids: BatchDeleteIds
