"""The id that an index gets from its options.

Catches:
- two different sets of options with one id, so the second build overwrites the first index
- a new id for an index that exists, so the user builds it again
- an id that a URL or a store refuses
"""

import re
from itertools import product

import pytest

from ragson_sdk.chunking.schemas import (
    ChunkContextMode,
    ChunkingConfig,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    SentenceWindowChunking,
    WholeDocumentChunking,
)
from ragson_sdk.ingestion.index_options import (
    DocumentParserName,
    IndexOptions,
    VectorQuantization,
)
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_server.application.indexes.service import index_id_for

SAFE_ID = re.compile(r"[a-z0-9][a-z0-9.-]*")
CHUNKERS: list[ChunkingConfig] = [
    WholeDocumentChunking(),
    FixedSizeChunking(chunk_size=100, chunk_overlap=20),
    FixedSizeChunking(chunk_size=100, chunk_overlap=2),
    RecursiveChunking(chunk_size=100, chunk_overlap=20),
    RecursiveChunking(chunk_size=1002, chunk_overlap=0),
    SentenceChunking(sentences_per_chunk=11, sentence_overlap=1),
    SentenceChunking(sentences_per_chunk=2, sentence_overlap=1),
    MarkdownHeadingsChunking(min_section_characters=0),
    MarkdownHeadingsChunking(min_section_characters=200),
    SemanticChunking(breakpoint_percentile=95),
    SemanticChunking(breakpoint_percentile=95, sentence_buffer_size=2),
    SemanticChunking(breakpoint_percentile=95, max_chunk_characters=1000),
    ParentChildChunking(parent_chunk_characters=2000, child_chunk_characters=400),
    ParentChildChunking(parent_chunk_characters=2000, child_chunk_characters=200),
    SentenceWindowChunking(window_sentences=2),
    SentenceWindowChunking(window_sentences=3),
]
# A sign in a model name becomes a hyphen, so two names that differ only by a sign share an id.
# No parser offers such a pair.
PARSERS = [
    {},
    {"parser": "text_layer"},
    {"parser": "docling", "parser_model": "rapidocr"},
    {"parser": "docling", "parser_model": "easyocr"},
    {"parser": "vision", "parser_model": "openai/gpt-4o"},
    {"parser": "vision", "parser_model": "openai/gpt-4o-mini"},
    {"parser": "mistral_ocr", "parser_model": "mistral-ocr-latest"},
    {"parser": "llamaparse", "parser_model": "cost_effective"},
    {"parser": "llamaparse", "parser_model": "agentic"},
    {"parser": "llamaparse", "parser_model": "agentic_plus"},
    {"parser": "azure_document_intelligence", "parser_model": "prebuilt-layout"},
]
CHUNKINGS = [
    chunker.model_copy(
        update={
            "include_breadcrumb": breadcrumb,
            "tabular_strategy": tables,
            "chunk_context": context,
        }
    )
    for chunker, breadcrumb, tables, context in product(
        CHUNKERS, (False, True), TabularStrategy, ChunkContextMode
    )
]
OPTIONS = [
    IndexOptions.model_validate(
        {**parser, "embedding_dimensions": dimensions, "quantization": quantization}
    )
    for parser, dimensions, quantization in product(PARSERS, (None, 256, 512), VectorQuantization)
]


def test_every_set_of_options_has_its_own_id():
    ids = [index_id_for(chunking, option) for chunking, option in product(CHUNKINGS, OPTIONS)]

    assert len(set(ids)) == len(ids)
    assert [index_id for index_id in ids if not SAFE_ID.fullmatch(index_id)] == []


@pytest.mark.parametrize(
    ("chunking", "option", "index_id"),
    [
        (RecursiveChunking(), IndexOptions(), "recursive-1000-200"),
        (
            SemanticChunking(chunk_context=ChunkContextMode.CONTEXTUAL),
            IndexOptions(embedding_dimensions=512, quantization=VectorQuantization.INT8),
            "semantic-p95-buffer1-max2000-contextual-dim-512-int8",
        ),
        (
            WholeDocumentChunking(
                tabular_strategy=TabularStrategy.ROWS_AS_TEXT, include_breadcrumb=True
            ),
            IndexOptions(parser=DocumentParserName.LLAMAPARSE, parser_model="agentic_plus"),
            "whole-doc-rows-breadcrumb-parser-llamaparse-agentic-plus",
        ),
    ],
)
def test_an_index_that_exists_keeps_its_id(
    chunking: ChunkingConfig, option: IndexOptions, index_id: str
):
    assert index_id_for(chunking, option) == index_id
