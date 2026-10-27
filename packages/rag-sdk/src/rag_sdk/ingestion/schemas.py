from datetime import datetime
from pathlib import Path

from pydantic import Field

from rag_sdk.chunking.schemas import ChunkerName, ChunkingConfig
from rag_sdk.chunks.schemas import Chunk
from rag_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel, ModelUsage

INGESTION_STEP_CHUNKING = "chunking"
INGESTION_STEP_EMBEDDING = "embedding"
INGESTION_STEP_LINKING = "linking"


class IngestionConfig(FrozenModel):
    knowledge_bases_directory: Path
    default_chunking: ChunkingConfig
    embedding_provider_type: str
    embed_batch_size: int = Field(default=256, ge=1)
    graph_batch_size: int = Field(default=100, ge=1)


class IngestionRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    chunking: ChunkingConfig | None = None
    rebuild: bool = False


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
