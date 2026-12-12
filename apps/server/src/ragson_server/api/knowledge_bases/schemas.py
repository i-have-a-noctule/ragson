from typing import Annotated

from pydantic import AfterValidator, Field

from ragson_sdk.chunking.schemas import ChunkingConfig
from ragson_sdk.core.schemas import FrozenModel
from ragson_server.api.schemas import BatchDeleteIds
from ragson_server.application.providers.role_schemas import ProviderSelection


class IngestRequestBody(FrozenModel):
    chunking: ChunkingConfig | None = None
    embedding: ProviderSelection | None = None


class KnowledgeBaseBatchDeleteRequest(FrozenModel):
    knowledge_base_ids: BatchDeleteIds


class IndexReference(FrozenModel):
    index_id: str = Field(min_length=1)
    embedding_model: str = Field(min_length=1)
    vector_store_connection_id: str = Field(min_length=1)

    @property
    def record_id(self) -> str:
        return f"{self.embedding_model}#{self.index_id}@{self.vector_store_connection_id}"


def _without_duplicate_references(references: list[IndexReference]) -> list[IndexReference]:
    if len(set(references)) != len(references):
        raise ValueError("indexes must be unique")
    return references


class IndexBatchDeleteRequest(FrozenModel):
    indexes: Annotated[
        list[IndexReference],
        Field(min_length=1),
        AfterValidator(_without_duplicate_references),
    ]
