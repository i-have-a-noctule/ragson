from pydantic import BaseModel, ConfigDict, Field

from ragson_sdk.chunking.schemas import ChunkingConfig
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_server.application.providers.role_schemas import ProviderSelection

DEFAULT_PREVIEW_DOCUMENTS_PER_PAGE = 10
MAX_PREVIEW_DOCUMENTS_PER_PAGE = 50


class ChunkPreview(BaseModel):
    model_config = ConfigDict(frozen=True)

    ordinal: int
    heading_path: str | None
    text: str
    characters: int


class DocumentChunkingPreview(BaseModel):
    model_config = ConfigDict(frozen=True)

    concept_path: str
    title: str
    characters: int
    chunks: list[ChunkPreview]


class DocumentOutline(BaseModel):
    model_config = ConfigDict(frozen=True)

    concept_path: str
    title: str
    characters: int
    # None for semantic chunking, which embeds every sentence: it chunks only the previewed ones.
    chunks: int | None
    # The chosen parser has not read this file yet, so the preview shows the other parse.
    reads_knowledge_base_parse: bool = False


class ChunkSizeBucket(BaseModel):
    model_config = ConfigDict(frozen=True)

    lower_bound_characters: int
    upper_bound_characters: int | None
    chunks: int


class ChunkSizeSummary(BaseModel):
    model_config = ConfigDict(frozen=True)

    documents: int
    chunks: int
    average_characters: float
    smallest_characters: int
    largest_characters: int
    size_buckets: list[ChunkSizeBucket]
    # The most model calls a contextual index makes for these documents; cached contexts are free.
    context_calls: int


class ChunkingPreviewRequest(BaseModel):
    chunking: ChunkingConfig
    page: int = Field(default=1, ge=1)
    documents_per_page: int = Field(
        default=DEFAULT_PREVIEW_DOCUMENTS_PER_PAGE, ge=1, le=MAX_PREVIEW_DOCUMENTS_PER_PAGE
    )
    embedding: ProviderSelection | None = None
    options: IndexOptions = IndexOptions()
    # Previews this one document in place of a page; page and documents_per_page are then ignored.
    concept_path: str | None = None


class ChunkingPreview(BaseModel):
    model_config = ConfigDict(frozen=True)

    knowledge_base_id: str
    chunking: ChunkingConfig
    page: int
    page_count: int
    documents_per_page: int
    total_documents: int
    documents: list[DocumentChunkingPreview]
    outline: list[DocumentOutline]
    knowledge_base_summary: ChunkSizeSummary | None
