from enum import StrEnum
from math import ceil
from typing import Annotated, Literal, Self

from pydantic import ConfigDict, Field, TypeAdapter, model_validator

from ragson_sdk.chunks.schemas import Chunk, ParentPassage
from ragson_sdk.core.parameters import ParameterSource, ParameterSpec, parameter_guidance
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tables.schemas import TabularStrategy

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
DEFAULT_PARENT_CHUNK_CHARACTERS = 2000
MINIMUM_PARENT_CHUNK_CHARACTERS = 500
DEFAULT_CHILD_CHUNK_CHARACTERS = 400
MAXIMUM_CHILD_CHUNK_CHARACTERS = 4000
DEFAULT_WINDOW_SENTENCES = 3
MAXIMUM_WINDOW_SENTENCES = 10
CHUNKING_ALGORITHM_VERSION = 2

PINECONE_CHUNKING_SOURCE = ParameterSource(
    label="Pinecone, Chunking strategies for LLM applications",
    url="https://www.pinecone.io/learn/chunking-strategies/",
)
LANGCHAIN_TEXT_SPLITTERS_SOURCE = ParameterSource(
    label="LangChain, Text splitters",
    url="https://python.langchain.com/docs/concepts/text_splitters/",
)
SEMANTIC_CHUNKING_SOURCE = ParameterSource(
    label="Kamradt, 5 levels of text splitting (semantic chunking)",
    url="https://github.com/FullStackRetrieval-com/RetrievalTutorials/blob/main/tutorials/LevelsOfTextSplitting/5_Levels_Of_Text_Splitting.ipynb",
)

PARENT_DOCUMENT_SOURCE = ParameterSource(
    label="LangChain, Parent document retriever",
    url="https://python.langchain.com/docs/how_to/parent_document_retriever/",
)
SENTENCE_WINDOW_SOURCE = ParameterSource(
    label="LlamaIndex, Sentence window retrieval",
    url="https://docs.llamaindex.ai/en/stable/examples/node_postprocessor/MetadataReplacementDemo/",
)


class ChunkerName(StrEnum):
    WHOLE_DOC = "whole_doc"
    FIXED_SIZE = "fixed_size"
    RECURSIVE = "recursive"
    SENTENCE = "sentence"
    MARKDOWN_HEADINGS = "markdown_headings"
    SEMANTIC = "semantic"
    PARENT_CHILD = "parent_child"
    SENTENCE_WINDOW = "sentence_window"


# The router picks these for spreadsheets by the table strategy; an index never chooses them.
class TableChunkerName(StrEnum):
    TABLE_PROFILE = "table_profile"
    TABLE_ROWS = "table_rows"


AnyChunkerName = ChunkerName | TableChunkerName


class ContentKind(StrEnum):
    PROSE = "prose"
    TABLE_PROFILE = "table_profile"
    TABLE_ROWS = "table_rows"
    # A concept that already is a table profile: written by knowledge bases built before CER-88.
    PROFILE_CONCEPT = "profile_concept"


class ChunkContextMode(StrEnum):
    """What a chunk is searched by, besides its own text."""

    NONE = "none"
    CONTEXTUAL = "contextual"
    LATE = "late"


class ChunkingParameters(FrozenModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    include_breadcrumb: bool = False
    tabular_strategy: TabularStrategy = TabularStrategy.TABLE_PROFILES
    chunk_context: ChunkContextMode = ChunkContextMode.NONE


class WholeDocumentChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.WHOLE_DOC] = ChunkerName.WHOLE_DOC


class CharacterWindowChunking(ChunkingParameters):
    chunk_size: int = Field(
        default=DEFAULT_CHUNK_SIZE_CHARACTERS,
        ge=MINIMUM_CHUNK_SIZE_CHARACTERS,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS,
        title="Chunk size",
        description="Maximum characters per chunk.",
        json_schema_extra=parameter_guidance(
            recommended_range="500-1500",
            sources=(PINECONE_CHUNKING_SOURCE, LANGCHAIN_TEXT_SPLITTERS_SOURCE),
        ),
    )
    chunk_overlap: int = Field(
        default=DEFAULT_CHUNK_OVERLAP_CHARACTERS,
        ge=0,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS - 1,
        title="Overlap",
        description=(
            "Characters repeated between neighbouring chunks. Must be smaller than the chunk size."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="10-20% of the chunk size",
            sources=(PINECONE_CHUNKING_SOURCE, LANGCHAIN_TEXT_SPLITTERS_SOURCE),
        ),
    )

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
        default=DEFAULT_SENTENCES_PER_CHUNK,
        ge=1,
        le=MAXIMUM_SENTENCES_PER_CHUNK,
        title="Sentences per chunk",
        description="How many sentences each chunk holds.",
        json_schema_extra=parameter_guidance(
            recommended_range="3-10", sources=(PINECONE_CHUNKING_SOURCE,)
        ),
    )
    sentence_overlap: int = Field(
        default=DEFAULT_SENTENCE_OVERLAP,
        ge=0,
        le=MAXIMUM_SENTENCES_PER_CHUNK - 1,
        title="Sentence overlap",
        description="Sentences repeated between neighbouring chunks.",
        json_schema_extra=parameter_guidance(
            recommended_range="0-2", sources=(PINECONE_CHUNKING_SOURCE,)
        ),
    )

    @model_validator(mode="after")
    def overlap_must_be_smaller_than_window(self) -> Self:
        if self.sentence_overlap >= self.sentences_per_chunk:
            raise ValueError("sentence_overlap must be smaller than sentences_per_chunk")
        return self


class MarkdownHeadingsChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.MARKDOWN_HEADINGS] = ChunkerName.MARKDOWN_HEADINGS
    min_section_characters: int = Field(
        default=DEFAULT_MINIMUM_SECTION_CHARACTERS,
        ge=0,
        le=MAXIMUM_MINIMUM_SECTION_CHARACTERS,
        title="Minimum section size",
        description="Sections shorter than this merge into the previous one.",
        json_schema_extra=parameter_guidance(
            recommended_range="100-500", sources=(LANGCHAIN_TEXT_SPLITTERS_SOURCE,)
        ),
    )


class SemanticChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.SEMANTIC] = ChunkerName.SEMANTIC
    breakpoint_percentile: int = Field(
        default=DEFAULT_BREAKPOINT_PERCENTILE,
        ge=MINIMUM_BREAKPOINT_PERCENTILE,
        le=MAXIMUM_BREAKPOINT_PERCENTILE,
        title="Breakpoint percentile",
        description=(
            "Cut where the distance between sentences is above this percentile. Higher means "
            "fewer, larger chunks."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="90-95", sources=(SEMANTIC_CHUNKING_SOURCE,)
        ),
    )
    sentence_buffer_size: int = Field(
        default=DEFAULT_SENTENCE_BUFFER_SIZE,
        ge=0,
        le=MAXIMUM_SENTENCE_BUFFER_SIZE,
        title="Sentence buffer",
        description="Neighbouring sentences embedded with each one to smooth the signal.",
        json_schema_extra=parameter_guidance(
            recommended_range="1", sources=(SEMANTIC_CHUNKING_SOURCE,)
        ),
    )
    max_chunk_characters: int = Field(
        default=DEFAULT_MAXIMUM_SEMANTIC_CHUNK_CHARACTERS,
        ge=MINIMUM_CHUNK_SIZE_CHARACTERS,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS,
        title="Maximum chunk size",
        description="Long topics are split again to stay under this many characters.",
        json_schema_extra=parameter_guidance(
            recommended_range="1000-3000", sources=(PINECONE_CHUNKING_SOURCE,)
        ),
    )


class ParentChildChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.PARENT_CHILD] = ChunkerName.PARENT_CHILD
    parent_chunk_characters: int = Field(
        default=DEFAULT_PARENT_CHUNK_CHARACTERS,
        ge=MINIMUM_PARENT_CHUNK_CHARACTERS,
        le=MAXIMUM_CHUNK_SIZE_CHARACTERS,
        title="Parent size",
        description="Maximum characters of the text the model reads around a match.",
        json_schema_extra=parameter_guidance(
            recommended_range="1500-4000", sources=(PARENT_DOCUMENT_SOURCE,)
        ),
    )
    child_chunk_characters: int = Field(
        default=DEFAULT_CHILD_CHUNK_CHARACTERS,
        ge=MINIMUM_CHUNK_SIZE_CHARACTERS,
        le=MAXIMUM_CHILD_CHUNK_CHARACTERS,
        title="Child size",
        description=(
            "Maximum characters of each chunk the search matches. Must be smaller than the parent."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="200-600", sources=(PARENT_DOCUMENT_SOURCE,)
        ),
    )

    @model_validator(mode="after")
    def child_must_be_smaller_than_parent(self) -> Self:
        if self.child_chunk_characters >= self.parent_chunk_characters:
            raise ValueError("child_chunk_characters must be smaller than parent_chunk_characters")
        return self


class SentenceWindowChunking(ChunkingParameters):
    chunker: Literal[ChunkerName.SENTENCE_WINDOW] = ChunkerName.SENTENCE_WINDOW
    window_sentences: int = Field(
        default=DEFAULT_WINDOW_SENTENCES,
        ge=1,
        le=MAXIMUM_WINDOW_SENTENCES,
        title="Window",
        description="Sentences the model reads on each side of the sentence the search matches.",
        json_schema_extra=parameter_guidance(
            recommended_range="2-5", sources=(SENTENCE_WINDOW_SOURCE,)
        ),
    )


ChunkingConfig = Annotated[
    WholeDocumentChunking
    | FixedSizeChunking
    | RecursiveChunking
    | SentenceChunking
    | MarkdownHeadingsChunking
    | SemanticChunking
    | ParentChildChunking
    | SentenceWindowChunking,
    Field(discriminator="chunker"),
]

chunking_config_adapter: TypeAdapter[ChunkingConfig] = TypeAdapter(ChunkingConfig)


def matches_per_passage(chunking: ChunkingConfig) -> int:
    """How many matched chunks can collapse into one passage, because they share its parent text."""
    if isinstance(chunking, ParentChildChunking):
        return ceil(chunking.parent_chunk_characters / chunking.child_chunk_characters)
    if isinstance(chunking, SentenceWindowChunking):
        return 2 * chunking.window_sentences + 1
    return 1


class TextSection(FrozenModel):
    heading_path: str | None = None
    text: str
    parent: ParentPassage | None = None


class TextSplit(FrozenModel):
    sections: tuple[TextSection, ...]
    usage: ModelUsage = ModelUsage()


class ChunkingRequest(FrozenModel):
    knowledge_base_id: str
    concept: ConceptDoc
    include_breadcrumb: bool = False


class ChunkingResult(FrozenModel):
    chunker: AnyChunkerName
    chunks: tuple[Chunk, ...]
    usage: ModelUsage = ModelUsage()


class ChunkerCatalog(FrozenModel):
    chunker: ChunkerName
    parameters: list[ParameterSpec]
