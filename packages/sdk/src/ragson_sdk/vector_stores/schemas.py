from datetime import datetime
from enum import StrEnum
from typing import Literal, Self

from pydantic import Field, model_validator

from ragson_sdk.chunking.schemas import ChunkingConfig
from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.ingestion.index_options import IndexOptions, VectorQuantization
from ragson_sdk.ingestion.schemas import IngestionReport

DistanceMetric = Literal["cosine"]
# Version 2 stores concept attributes as flat, filterable record fields; version 3 adds the root
# folder of each chunk.
LEGACY_RECORD_FORMAT_VERSION = 1
CONCEPT_FILTER_RECORD_FORMAT_VERSION = 2
ROOT_FOLDER_RECORD_FORMAT_VERSION = 3
CURRENT_RECORD_FORMAT_VERSION = ROOT_FOLDER_RECORD_FORMAT_VERSION


class VectorStoreName(StrEnum):
    CHROMA = "chroma"
    QDRANT = "qdrant"
    PGVECTOR = "pgvector"
    PINECONE = "pinecone"
    WEAVIATE = "weaviate"
    ELASTICSEARCH = "elasticsearch"
    OPENSEARCH = "opensearch"
    MILVUS = "milvus"
    LANCEDB = "lancedb"
    S3_VECTORS = "s3_vectors"


class CollectionManifest(FrozenModel):
    embedding_model: str
    embedding_provider_type: str
    embedding_dimensions: int = Field(gt=0)
    index_id: str = DEFAULT_INDEX_ID
    distance_metric: DistanceMetric = "cosine"
    chunking: ChunkingConfig
    options: IndexOptions = IndexOptions()
    # The model that wrote the contexts of a contextual index.
    # Oldest first. A context that one of them wrote is never paid for again.
    chunk_context_models: tuple[str, ...] = ()
    last_ingested_at: datetime
    last_report: IngestionReport | None = None
    record_format_version: int = LEGACY_RECORD_FORMAT_VERSION
    source_fingerprint: str | None = None
    source_fingerprint_expires_at: datetime | None = None
    # An incremental ingestion keeps the manifest while it writes, so it marks it instead.
    building: bool = False

    @property
    def has_current_record_format(self) -> bool:
        return self.record_format_version >= CURRENT_RECORD_FORMAT_VERSION

    def can_filter(self, concept_filter: ConceptFilter) -> bool:
        required_version = (
            ROOT_FOLDER_RECORD_FORMAT_VERSION
            if concept_filter.root_folders
            else CONCEPT_FILTER_RECORD_FORMAT_VERSION
        )
        return self.record_format_version >= required_version


class VectorCollection(FrozenModel):
    name: str
    chunk_count: int = Field(ge=0)
    manifest: CollectionManifest | None = None


class VectorUpsertRequest(FrozenModel):
    collection: str
    chunks: tuple[Chunk, ...]
    vectors: tuple[EmbeddingVector, ...]
    manifest: CollectionManifest | None = None
    # Named on every write, because the first one creates the collection before its manifest.
    quantization: VectorQuantization = VectorQuantization.NONE

    @model_validator(mode="after")
    def one_vector_per_chunk(self) -> Self:
        if len(self.chunks) != len(self.vectors):
            raise ValueError("every chunk needs exactly one vector")
        return self

    @property
    def collection_dimensions(self) -> int | None:
        if self.vectors:
            return len(self.vectors[0])
        return self.manifest.embedding_dimensions if self.manifest else None


class VectorQueryRequest(FrozenModel):
    collection: str
    vector: EmbeddingVector = Field(min_length=1)
    top_k: int = Field(gt=0)
    concept_filter: ConceptFilter | None = None
    quantization: VectorQuantization = VectorQuantization.NONE
    rescore: bool = True


class VectorMatch(FrozenModel):
    chunk: Chunk
    # Raw vendor value: float32 rounding can land just outside [-1, 1]; the base clamps it.
    cosine_similarity: float


class ChunkVectorsRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]


class ChunkFetchRequest(FrozenModel):
    collection: str
    concept_paths: tuple[str, ...] | None = None


class ChunkDeletionRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]


class StoredVector(FrozenModel):
    chunk: Chunk
    vector: EmbeddingVector


class CollectionCopyRequest(FrozenModel):
    source: str
    target: str
    index_id: str
    # The copy refuses a source with another count and leaves the target as it is.
    expected_chunks: int | None = None

    @model_validator(mode="after")
    def distinct_collections(self) -> Self:
        if self.source == self.target:
            raise ValueError("a collection cannot be copied onto itself")
        return self
