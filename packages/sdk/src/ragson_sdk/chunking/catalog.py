from collections.abc import Mapping

from ragson_sdk.chunking.schemas import (
    ChunkerCatalog,
    ChunkerName,
    ChunkingParameters,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    SentenceWindowChunking,
    WholeDocumentChunking,
)
from ragson_sdk.core.parameters import describe_parameters

CHUNKING_CONFIG_CLASSES: Mapping[ChunkerName, type[ChunkingParameters]] = {
    ChunkerName.RECURSIVE: RecursiveChunking,
    ChunkerName.FIXED_SIZE: FixedSizeChunking,
    ChunkerName.SENTENCE: SentenceChunking,
    ChunkerName.MARKDOWN_HEADINGS: MarkdownHeadingsChunking,
    ChunkerName.SEMANTIC: SemanticChunking,
    ChunkerName.PARENT_CHILD: ParentChildChunking,
    ChunkerName.SENTENCE_WINDOW: SentenceWindowChunking,
    ChunkerName.WHOLE_DOC: WholeDocumentChunking,
}

# The chunker picks the config class; the breadcrumb and the table strategy apply to every chunker.
FIELDS_OUTSIDE_THE_CHUNKER_PARAMETERS = frozenset(
    {"chunker", "include_breadcrumb", "tabular_strategy"}
)


def chunker_catalog() -> list[ChunkerCatalog]:
    return [
        ChunkerCatalog(
            chunker=chunker,
            parameters=describe_parameters(
                config_class, excluded_fields=FIELDS_OUTSIDE_THE_CHUNKER_PARAMETERS
            ),
        )
        for chunker, config_class in CHUNKING_CONFIG_CLASSES.items()
    ]
