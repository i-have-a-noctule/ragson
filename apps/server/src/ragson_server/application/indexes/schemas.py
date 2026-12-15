import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum

from pydantic import BaseModel, Field

from ragson_sdk.chunking.schemas import ChunkerName, ChunkingConfig
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions, VectorQuantization
from ragson_sdk.vector_stores.footprint import VectorFootprint
from ragson_sdk.vector_stores.quantization import RescoreControl
from ragson_server.application.entity_graphs.schemas import EntityGraphSummary
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.catalogs.schemas import InfrastructureType


class IndexStatus(StrEnum):
    BUILDING = "building"
    READY = "ready"
    FAILED = "failed"


class IndexBuild(BaseModel):
    knowledge_base_id: str
    index_id: str
    embedding_model: str
    vector_store_connection_id: str
    chunking: ChunkingConfig
    options: IndexOptions = IndexOptions()
    status: IndexStatus = IndexStatus.BUILDING
    progress: ProgressUpdate | None = None
    error: str | None = None
    started_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    finished_at: datetime | None = None


class IndexInfo(FrozenModel):
    knowledge_base_id: str
    index_id: str
    is_default: bool
    status: IndexStatus
    vector_store_connection_id: str
    vector_store_name: str
    vector_store_type: InfrastructureType
    in_default_vector_store: bool
    chunker: ChunkerName | None = None
    chunking: ChunkingConfig | None = None
    options: IndexOptions = IndexOptions()
    chunks: int = 0
    average_chunk_characters: float | None = None
    embedding_model: str | None = None
    embedding_provider_type: str | None = None
    embedding_dimensions: int | None = None
    vector_footprint: VectorFootprint | None = None
    last_ingested_at: datetime | None = None
    progress: ProgressUpdate | None = None
    error: str | None = None
    uses_current_embedding_model: bool = False
    # Only a ready index has one.
    entity_graph: EntityGraphSummary | None = None


class DefaultIndexLocation(FrozenModel):
    vector_store_connection_id: str
    embedding_model: str


class DefaultIndexCandidate(DefaultIndexLocation):
    embedding_provider_type: str
    is_ready: bool
    last_ingested_at: datetime


@dataclass(frozen=True, slots=True)
class DefaultIndexSearch:
    """Where a search of the default index goes; no embedding when the role default embeds it."""

    vector_store_connection_id: str
    embedding: ProviderSelection | None


class IndexBuildRequest(BaseModel):
    chunking: ChunkingConfig
    options: IndexOptions = IndexOptions()
    replace_default: bool = False
    embedding: ProviderSelection | None = None
    vector_store_connection_id: str | None = None


class EmbeddingDimensionChoices(FrozenModel):
    models: tuple[str, ...]
    full_size: int
    sizes: tuple[int, ...]
    documentation_url: str


class VectorFormatChoice(FrozenModel):
    quantization: VectorQuantization
    # None when the store can not hold the format.
    rescore: RescoreControl | None
    note: str | None


class StoreVectorFormats(FrozenModel):
    store_type: InfrastructureType
    formats: tuple[VectorFormatChoice, ...]


class DocumentParserInfo(FrozenModel):
    parser: DocumentParserName
    label: str
    description: str
    formats: tuple[DocumentFormat, ...]
    # The first one is the default.
    models: tuple[str, ...]
    is_paid: bool
    unavailable_reason: str | None


class IndexOptionCatalog(FrozenModel):
    embedding_dimensions: tuple[EmbeddingDimensionChoices, ...]
    vector_formats: tuple[StoreVectorFormats, ...]
    parsers: tuple[DocumentParserInfo, ...]


class IndexBuildSubmission(BaseModel):
    knowledge_base_id: str
    index_id: str
    status: IndexStatus
    vector_store_connection_id: str


@dataclass(frozen=True, slots=True)
class IndexBuildBatching:
    open_app_database: AppDatabaseOpener
    embedding_connection_id: str
    stop_requested: asyncio.Event
