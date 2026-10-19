from datetime import datetime
from enum import StrEnum
from typing import Literal, Self

from pydantic import Field, model_validator

from rag_sdk.chunking.schemas import ChunkingConfig
from rag_sdk.chunks.schemas import Chunk
from rag_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel
from rag_sdk.embeddings.schemas import EmbeddingVector
from rag_sdk.ingestion.schemas import IngestionReport

DistanceMetric = Literal["cosine"]


class VectorStoreName(StrEnum):
    CHROMA = "chroma"
    QDRANT = "qdrant"
    PGVECTOR = "pgvector"
    PINECONE = "pinecone"
    WEAVIATE = "weaviate"


class CollectionManifest(FrozenModel):
    embedding_model: str
    embedding_provider_type: str
    embedding_dimensions: int = Field(gt=0)
    index_id: str = DEFAULT_INDEX_ID
    distance_metric: DistanceMetric = "cosine"
    chunking: ChunkingConfig
    last_ingested_at: datetime
    last_report: IngestionReport | None = None


class VectorCollection(FrozenModel):
    name: str
    chunk_count: int = Field(ge=0)
    manifest: CollectionManifest | None = None


class VectorUpsertRequest(FrozenModel):
    collection: str
    chunks: tuple[Chunk, ...]
    vectors: tuple[EmbeddingVector, ...]
    manifest: CollectionManifest | None = None

    @model_validator(mode="after")
    def one_vector_per_chunk(self) -> Self:
        if len(self.chunks) != len(self.vectors):
            raise ValueError("every chunk needs exactly one vector")
        return self


class VectorQueryRequest(FrozenModel):
    collection: str
    vector: EmbeddingVector = Field(min_length=1)
    top_k: int = Field(gt=0)


class VectorMatch(FrozenModel):
    chunk: Chunk
    # Raw vendor value: float32 rounding can land just outside [-1, 1]; the base clamps it.
    cosine_similarity: float


class ChunkFetchRequest(FrozenModel):
    collection: str
    concept_paths: tuple[str, ...] | None = None


class ChunkDeletionRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]
