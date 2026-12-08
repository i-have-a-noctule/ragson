from typing import assert_never

from rag_sdk.chunking.base import Chunker
from rag_sdk.chunking.chunkers.fixed_size import FixedSizeChunker
from rag_sdk.chunking.chunkers.markdown_headings import MarkdownHeadingChunker
from rag_sdk.chunking.chunkers.recursive import RecursiveChunker
from rag_sdk.chunking.chunkers.semantic import SemanticChunker
from rag_sdk.chunking.chunkers.sentence import SentenceChunker
from rag_sdk.chunking.chunkers.table_profile import TableProfileChunker
from rag_sdk.chunking.chunkers.table_rows import TableRowsChunker
from rag_sdk.chunking.chunkers.whole_document import WholeDocumentChunker
from rag_sdk.chunking.routing import ChunkerRouter
from rag_sdk.chunking.schemas import (
    ChunkerName,
    ChunkingConfig,
    ContentKind,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    WholeDocumentChunking,
    chunking_config_adapter,
)
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.tracing.base import TracingRuntime


def default_chunking_config(
    *, chunker: ChunkerName, chunk_size: int, chunk_overlap: int
) -> ChunkingConfig:
    return chunking_config_adapter.validate_python(
        {"chunker": chunker, "chunk_size": chunk_size, "chunk_overlap": chunk_overlap}
    )


def build_chunker(
    config: ChunkingConfig,
    *,
    embedding_model: EmbeddingModel,
    tracing: TracingRuntime | None = None,
) -> Chunker:
    match config:
        case WholeDocumentChunking():
            return WholeDocumentChunker(tracing=tracing)
        case FixedSizeChunking():
            return FixedSizeChunker(config=config, tracing=tracing)
        case RecursiveChunking():
            return RecursiveChunker(config=config, tracing=tracing)
        case SentenceChunking():
            return SentenceChunker(config=config, tracing=tracing)
        case MarkdownHeadingsChunking():
            return MarkdownHeadingChunker(config=config, tracing=tracing)
        case SemanticChunking():
            return SemanticChunker(config=config, embedding_model=embedding_model, tracing=tracing)
        case _:
            assert_never(config)


def build_chunker_router(
    config: ChunkingConfig,
    *,
    embedding_model: EmbeddingModel,
    tracing: TracingRuntime | None = None,
) -> ChunkerRouter:
    return ChunkerRouter(
        routes={
            ContentKind.TABLE_PROFILE: TableProfileChunker(tracing=tracing),
            ContentKind.TABLE_ROWS: TableRowsChunker(tracing=tracing),
            ContentKind.PROFILE_CONCEPT: WholeDocumentChunker(tracing=tracing),
        },
        fallback=build_chunker(config, embedding_model=embedding_model, tracing=tracing),
        strategy=config.tabular_strategy,
    )
