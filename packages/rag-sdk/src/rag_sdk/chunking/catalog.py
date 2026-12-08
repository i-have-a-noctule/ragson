from collections.abc import Mapping

from rag_sdk.chunking.schemas import (
    ChunkerCatalog,
    ChunkerName,
    ChunkingParameters,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    WholeDocumentChunking,
)
from rag_sdk.core.parameters import describe_parameters

# The router picks these for spreadsheets by the table strategy; an index never chooses them.
TABLE_CHUNKERS = frozenset({ChunkerName.TABLE_PROFILE, ChunkerName.TABLE_ROWS})

CHUNKING_CONFIG_CLASSES: Mapping[ChunkerName, type[ChunkingParameters]] = {
    ChunkerName.RECURSIVE: RecursiveChunking,
    ChunkerName.FIXED_SIZE: FixedSizeChunking,
    ChunkerName.SENTENCE: SentenceChunking,
    ChunkerName.MARKDOWN_HEADINGS: MarkdownHeadingsChunking,
    ChunkerName.SEMANTIC: SemanticChunking,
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
