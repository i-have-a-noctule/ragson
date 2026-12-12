from typing import assert_never

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.chunkers.fixed_size import FixedSizeChunker
from ragson_sdk.chunking.chunkers.markdown_headings import MarkdownHeadingChunker
from ragson_sdk.chunking.chunkers.parent_child import ParentChildChunker
from ragson_sdk.chunking.chunkers.recursive import RecursiveChunker
from ragson_sdk.chunking.chunkers.semantic import SemanticChunker
from ragson_sdk.chunking.chunkers.sentence import SentenceChunker
from ragson_sdk.chunking.chunkers.sentence_window import SentenceWindowChunker
from ragson_sdk.chunking.chunkers.table_profile import TableProfileChunker
from ragson_sdk.chunking.chunkers.table_rows import TableRowsChunker
from ragson_sdk.chunking.chunkers.whole_document import WholeDocumentChunker
from ragson_sdk.chunking.routing import ChunkerRouter
from ragson_sdk.chunking.schemas import (
    ChunkerName,
    ChunkingConfig,
    ContentKind,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    SentenceWindowChunking,
    WholeDocumentChunking,
    chunking_config_adapter,
)
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.tracing.base import TracingRuntime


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
            chunker = WholeDocumentChunker(tracing=tracing)
        case FixedSizeChunking():
            chunker = FixedSizeChunker(config=config, tracing=tracing)
        case RecursiveChunking():
            chunker = RecursiveChunker(config=config, tracing=tracing)
        case SentenceChunking():
            chunker = SentenceChunker(config=config, tracing=tracing)
        case MarkdownHeadingsChunking():
            chunker = MarkdownHeadingChunker(config=config, tracing=tracing)
        case SemanticChunking():
            chunker = SemanticChunker(
                config=config, embedding_model=embedding_model, tracing=tracing
            )
        case ParentChildChunking():
            chunker = ParentChildChunker(config=config, tracing=tracing)
        case SentenceWindowChunking():
            chunker = SentenceWindowChunker(config=config, tracing=tracing)
        case _:
            assert_never(config)
    return chunker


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
