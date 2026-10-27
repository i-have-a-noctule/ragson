from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import ConfigDict, Field, TypeAdapter, model_validator

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_sdk.knowledge.schemas import ConceptDoc

DEFAULT_CHUNK_SIZE_CHARACTERS = 1000
DEFAULT_CHUNK_OVERLAP_CHARACTERS = 200
MINIMUM_CHUNK_SIZE_CHARACTERS = 100
MAXIMUM_CHUNK_SIZE_CHARACTERS = 8000
DEFAULT_SENTENCES_PER_CHUNK = 5
DEFAULT_SENTENCE_OVERLAP = 1
MAXIMUM_SENTENCES_PER_CHUNK = 50
DEFAULT_MINIMUM_SECTION_CHARACTERS = 200
MAXIMUM_MINIMUM_SECTION_CHARACTERS = 4000
DEFAULT_BREAKPOINT_PERCENTILE = 95
MINIMUM_BREAKPOINT_PERCENTILE = 50
MAXIMUM_BREAKPOINT_PERCENTILE = 99
DEFAULT_SENTENCE_BUFFER_SIZE = 1
MAXIMUM_SENTENCE_BUFFER_SIZE = 5
DEFAULT_MAXIMUM_SEMANTIC_CHUNK_CHARACTERS = 2000
# Part of the ingestion source fingerprint: bump it when any chunker, or text_splitting.py,
# changes its output, so unchanged knowledge bases are chunked again.
CHUNKING_ALGORITHM_VERSION = 1


class ChunkerName(StrEnum):
    WHOLE_DOC = "whole_doc"
    FIXED_SIZE = "fixed_size"
    RECURSIVE = "recursive"
    SENTENCE = "sentence"
    MARKDOWN_HEADINGS = "markdown_headings"
    SEMANTIC = "semantic"


class ChunkingParameters(FrozenModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class WholeDocumentChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.WHOLE_DOC] = ChunkerName.WHOLE_DOC


class CharacterWindowChunking(ChunkingParameters):
    chunk_size: int = Field(
        default=DEFAULT_CHUNK_SIZE_CHARACTERS,
        ge=MINIMUM_CHUNK_SIZE_CHARACTERS,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS,
    )
    chunk_overlap: int = Field(default=DEFAULT_CHUNK_OVERLAP_CHARACTERS, ge=0)

    @model_validator(mode="after")
    def overlap_must_be_smaller_than_chunk(self) -> Self:
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")
        return self


class FixedSizeChunking(CharacterWindowChunking):
    chunker: Literal[ChunkerName.FIXED_SIZE] = ChunkerName.FIXED_SIZE


class RecursiveChunking(CharacterWindowChunking):
    chunker: Literal[ChunkerName.RECURSIVE] = ChunkerName.RECURSIVE


class SentenceChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.SENTENCE] = ChunkerName.SENTENCE
    sentences_per_chunk: int = Field(
        default=DEFAULT_SENTENCES_PER_CHUNK, ge=1, le=MAXIMUM_SENTENCES_PER_CHUNK
    )
    sentence_overlap: int = Field(default=DEFAULT_SENTENCE_OVERLAP, ge=0)

    @model_validator(mode="after")
    def overlap_must_be_smaller_than_window(self) -> Self:
        if self.sentence_overlap >= self.sentences_per_chunk:
            raise ValueError("sentence_overlap must be smaller than sentences_per_chunk")
        return self


class MarkdownHeadingsChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.MARKDOWN_HEADINGS] = ChunkerName.MARKDOWN_HEADINGS
    min_section_characters: int = Field(
        default=DEFAULT_MINIMUM_SECTION_CHARACTERS, ge=0, le=MAXIMUM_MINIMUM_SECTION_CHARACTERS
    )


class SemanticChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.SEMANTIC] = ChunkerName.SEMANTIC
    breakpoint_percentile: int = Field(
        default=DEFAULT_BREAKPOINT_PERCENTILE,
        ge=MINIMUM_BREAKPOINT_PERCENTILE,
        le=MAXIMUM_BREAKPOINT_PERCENTILE,
    )
    sentence_buffer_size: int = Field(
        default=DEFAULT_SENTENCE_BUFFER_SIZE, ge=0, le=MAXIMUM_SENTENCE_BUFFER_SIZE
    )
    max_chunk_characters: int = Field(
        default=DEFAULT_MAXIMUM_SEMANTIC_CHUNK_CHARACTERS,
        ge=MINIMUM_CHUNK_SIZE_CHARACTERS,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS,
    )


ChunkingConfig = Annotated[
    WholeDocumentChunking
    | FixedSizeChunking
    | RecursiveChunking
    | SentenceChunking
    | MarkdownHeadingsChunking
    | SemanticChunking,
    Field(discriminator="chunker"),
]

chunking_config_adapter: TypeAdapter[ChunkingConfig] = TypeAdapter(ChunkingConfig)


class TextSection(FrozenModel):
    heading_path: str | None = None
    text: str


class TextSplit(FrozenModel):
    sections: tuple[TextSection, ...]
    usage: ModelUsage = ModelUsage()


class ChunkingRequest(FrozenModel):
    knowledge_base_id: str
    concept: ConceptDoc


class ChunkingResult(FrozenModel):
    chunker: ChunkerName
    chunks: tuple[Chunk, ...]
    usage: ModelUsage = ModelUsage()
