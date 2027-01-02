from datetime import datetime
from pathlib import Path

from pydantic import Field

from ragson_sdk.chunking.schemas import ChunkerName, ChunkingConfig, ChunkingResult
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel, ModelUsage
from ragson_sdk.embedding_batches.schemas import EmbeddingBatchHandle
from ragson_sdk.ingestion.index_options import IndexOptions

INGESTION_STEP_CHUNKING = "chunking"
INGESTION_STEP_CHUNK_CONTEXT = "chunk_context"
INGESTION_STEP_EMBEDDING_BATCH = "embedding_batch"
INGESTION_STEP_EMBEDDING = "embedding"
INGESTION_STEP_LINKING = "linking"


class IngestionConfig(FrozenModel):
    knowledge_bases_directory: Path
    default_chunking: ChunkingConfig
    embedding_provider_type: str
    embed_batch_size: int = Field(default=256, ge=1)
    # The embedding requests sent before the oldest one is written.
    embedding_requests_ahead: int = Field(default=1, ge=1)
    graph_batch_size: int = Field(default=100, ge=1)
    batch_min_chunks: int = Field(default=500, ge=1)
    batch_poll_interval_seconds: float = Field(default=30, gt=0)


class IngestionRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    chunking: ChunkingConfig | None = None
    # None keeps the options that the index was built with.
    options: IndexOptions | None = None
    rebuild: bool = False
    use_provider_batch: bool = False


class SourceFingerprint(FrozenModel):
    digest: str
    expires_at: datetime | None


class IngestionReport(FrozenModel):
    knowledge_base_id: str
    index_id: str
    concepts: int
    chunks_total: int
    chunks_upserted: int
    chunks_unchanged: int
    chunks_deleted: int
    average_chunk_characters: float
    concepts_deleted_from_graph: int
    edges_created: int
    edges_skipped_broken: int
    embedding_model: str
    chunker: ChunkerName
    chunking: ChunkingConfig
    options: IndexOptions = IndexOptions()
    ingested_at: datetime
    duration_ms: float
    rebuilt: bool = False
    skipped_unchanged: bool = False
    usage: ModelUsage = ModelUsage()


class ChunkDiff(FrozenModel):
    fresh_chunks: tuple[Chunk, ...]
    changed_chunks: tuple[Chunk, ...]
    stale_chunk_ids: tuple[str, ...]
    usage: ModelUsage = ModelUsage()


class EmbeddedChunks(FrozenModel):
    dimensions: int | None = None
    usage: ModelUsage = ModelUsage()


class GraphSyncReport(FrozenModel):
    edges_created: int = 0
    edges_skipped_broken: int = 0
    concepts_deleted: int = 0


class EmbeddingBatchCheckpoint(FrozenModel):
    collection: str
    chunk_digest: str
    handles: tuple[EmbeddingBatchHandle, ...]


class ContextualChunking(FrozenModel):
    results: tuple[ChunkingResult, ...]
    # Every model that wrote a context of the index, oldest first.
    context_models: tuple[str, ...] = ()


class PreparedChunking(FrozenModel):
    preparation_key: str
    results: tuple[ChunkingResult, ...]
    context_models: tuple[str, ...] = ()


class FinishedBatches(FrozenModel):
    handles: tuple[EmbeddingBatchHandle, ...] = ()
    fallback_reasons: tuple[str, ...] = ()
