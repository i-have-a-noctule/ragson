import json
from hashlib import sha256

from rag_sdk.chunking.factory import build_chunker
from rag_sdk.chunking.schemas import (
    CHUNKING_ALGORITHM_VERSION,
    ChunkingConfig,
    ChunkingRequest,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    WholeDocumentChunking,
)
from rag_sdk.knowledge.schemas import ConceptDoc
from rag_sdk.testing.embeddings import FakeEmbeddingModel

SAMPLE_PARAGRAPH = (
    "Hybrid search combines lexical BM25 ranking with dense embeddings. "
    "Reciprocal rank fusion merges both rankings into one list. "
    "A reranker then reorders the fused candidates by relevance. "
)
SAMPLE_BODY = (
    "# Hybrid search\n\n"
    + SAMPLE_PARAGRAPH * 8
    + "\n\n## Fusion\n\n"
    + SAMPLE_PARAGRAPH * 6
    + "\n\n## Reranking\n\n"
    + SAMPLE_PARAGRAPH * 4
)
SAMPLE_CONCEPT = ConceptDoc(
    path="concepts/hybrid.md",
    concept_type="concept",
    title="Hybrid search",
    body=SAMPLE_BODY,
    content_hash="sample-hash",
)
DEFAULT_CHUNKING_CONFIGS: tuple[ChunkingConfig, ...] = (
    WholeDocumentChunking(),
    FixedSizeChunking(),
    RecursiveChunking(),
    SentenceChunking(),
    MarkdownHeadingsChunking(),
    SemanticChunking(),
)
CHUNK_OUTPUT_DIGESTS_BY_ALGORITHM_VERSION: dict[int, dict[str, str]] = {
    1: {
        "whole_doc": "17cf44b24d7fe76646a8165eacf1e56782b3d200497d650ff8530294deda810c",
        "fixed_size": "7f37f16f22247fd3dac2f1d0bc3a35c9e6c6774ba4d812171bc720ba2dea47e8",
        "recursive": "1bf71ca4ca02d45aa5c27774d38b4adf79c9fde636b9945ed34d800d346c006c",
        "sentence": "a51c0183b1d49928db51ee1ec9dad9d1c586f1e8f904a6f4f5933256bbe5135a",
        "markdown_headings": "155642afc86cf8f9bcbfe80eeb5aef9e91b42a1f2d2ea4871e3573922cf6a7e5",
        "semantic": "e006aea02b4b7745c3eb30384af8bb1d7bb96c8d694cd0ac92c0d07d6ca2d3b7",
    },
}
CHANGED_OUTPUT_MESSAGE = (
    "Chunker output changed. Bump CHUNKING_ALGORITHM_VERSION and record the new digests here, "
    "otherwise the ingestion fingerprint keeps unchanged knowledge bases on their old chunks."
)


def chunk_output_digest(config: ChunkingConfig) -> str:
    chunker = build_chunker(config, embedding_model=FakeEmbeddingModel())
    chunking = chunker.chunk(ChunkingRequest(knowledge_base_id="sample", concept=SAMPLE_CONCEPT))
    chunk_payloads = [chunk.model_dump(mode="json") for chunk in chunking.chunks]
    return sha256(json.dumps(chunk_payloads, sort_keys=True).encode()).hexdigest()


def test_chunker_output_matches_the_chunking_algorithm_version():
    digests_by_chunker = {
        str(config.chunker): chunk_output_digest(config) for config in DEFAULT_CHUNKING_CONFIGS
    }

    expected_digests = CHUNK_OUTPUT_DIGESTS_BY_ALGORITHM_VERSION[CHUNKING_ALGORITHM_VERSION]
    assert digests_by_chunker == expected_digests, CHANGED_OUTPUT_MESSAGE
