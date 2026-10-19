from rag_sdk.chunking.schemas import ChunkingConfig
from rag_sdk.core.schemas import FrozenModel
from rag_server.application.providers.role_schemas import ProviderSelection


class IngestRequestBody(FrozenModel):
    chunking: ChunkingConfig | None = None
    embedding: ProviderSelection | None = None
