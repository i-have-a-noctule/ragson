import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum

from pydantic import BaseModel, Field

from rag_sdk.chunking.schemas import ChunkerName, ChunkingConfig
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.core.schemas import FrozenModel
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.infrastructure.app_database.base import IndexBuildResumeStore


class IndexStatus(StrEnum):
    BUILDING = "building"
    READY = "ready"
    FAILED = "failed"


class IndexBuild(BaseModel):
    knowledge_base_id: str
    index_id: str
    embedding_model: str
    chunking: ChunkingConfig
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
    chunker: ChunkerName | None = None
    chunking: ChunkingConfig | None = None
    chunks: int = 0
    average_chunk_characters: float | None = None
    embedding_model: str | None = None
    embedding_provider_type: str | None = None
    last_ingested_at: datetime | None = None
    progress: ProgressUpdate | None = None
    error: str | None = None
    uses_current_embedding_model: bool = False


class IndexBuildRequest(BaseModel):
    chunking: ChunkingConfig
    replace_default: bool = False
    embedding: ProviderSelection | None = None


class IndexBuildSubmission(BaseModel):
    knowledge_base_id: str
    index_id: str
    status: IndexStatus


@dataclass(frozen=True, slots=True)
class IndexBuildBatching:
    resume_store: Callable[[], IndexBuildResumeStore]
    embedding_connection_id: str
    stop_requested: threading.Event
