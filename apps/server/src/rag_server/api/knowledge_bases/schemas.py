from rag_sdk.chunking.schemas import ChunkingConfig
from rag_sdk.core.schemas import FrozenModel
from rag_server.api.schemas import BatchDeleteIds
from rag_server.application.providers.role_schemas import ProviderSelection


class IngestRequestBody(FrozenModel):
    chunking: ChunkingConfig | None = None
    embedding: ProviderSelection | None = None


class KnowledgeBaseBatchDeleteRequest(FrozenModel):
    knowledge_base_ids: BatchDeleteIds


class IndexBatchDeleteRequest(FrozenModel):
    index_ids: BatchDeleteIds
    embedding_connection_id: str | None = None
    embedding_model: str | None = None
