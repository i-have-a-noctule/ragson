import json
from hashlib import sha256

from ragson_sdk.chunking.factory import build_chunker
from ragson_sdk.chunking.schemas import (
    CHUNKING_ALGORITHM_VERSION,
    ChunkingConfig,
    ChunkingRequest,
    FixedSizeChunking,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SemanticChunking,
    SentenceChunking,
    SentenceWindowChunking,
    WholeDocumentChunking,
)
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.testing.embeddings import FakeEmbeddingModel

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
    ParentChildChunking(),
    SentenceWindowChunking(),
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
    2: {
        "whole_doc": "39e26aa7eece8398b73405caee5df5bcdff57c65a2d4975c5ed66d633b19510e",
        "fixed_size": "0a477c4b1d7afaf388577ca4708df11a86e9e0f34cd2902448db50a1c7774ff1",
        "recursive": "69d75977ef52b8858bfa2f482b672d3e0611d04223f4e56678d6d8cdf4f617ea",
        "sentence": "e445970253e9cfa6536b5fce4dd8c1005362613d8b09a99000b4b8e533aea04b",
        "markdown_headings": "f51c006601ce8cfec24af4765e50c0829843ec42ea3fb2be2cf57e923e43b606",
        "semantic": "2cad0d3a3f06e69f58cd2fd8b9e90c89e2bd4ea1eb6f73aa353a35d0e83fb26c",
        "parent_child": "07a370d9b0a52fd6c03f07b6bdf6618a88f4f30e1fcff1d6363ea2884382124f",
        "sentence_window": "6a234bc0997397e1132e340531b9d08a16dae728610035b53a3272629d749292",
    },
}
CHANGED_OUTPUT_MESSAGE = (
    "Chunker output changed. Bump CHUNKING_ALGORITHM_VERSION and record the new digests here, "
    "otherwise the ingestion fingerprint keeps unchanged knowledge bases on their old chunks."
)


# Added after version 2: a chunk without the field is the same output as before it existed.
FIELDS_ADDED_LATER = ("parent", "context")


def chunk_payload(chunk: Chunk) -> dict[str, object]:
    payload = chunk.model_dump(mode="json")
    return {
        field: value
        for field, value in payload.items()
        if value is not None or field not in FIELDS_ADDED_LATER
    }


async def chunk_output_digest(config: ChunkingConfig) -> str:
    chunker = build_chunker(config, embedding_model=FakeEmbeddingModel())
    chunking = await chunker.chunk(
        ChunkingRequest(knowledge_base_id="sample", concept=SAMPLE_CONCEPT)
    )
    chunk_payloads = [chunk_payload(chunk) for chunk in chunking.chunks]
    return sha256(json.dumps(chunk_payloads, sort_keys=True).encode()).hexdigest()


async def test_chunker_output_matches_the_chunking_algorithm_version():
    digests_by_chunker = {
        str(config.chunker): await chunk_output_digest(config)
        for config in DEFAULT_CHUNKING_CONFIGS
    }

    expected_digests = CHUNK_OUTPUT_DIGESTS_BY_ALGORITHM_VERSION[CHUNKING_ALGORITHM_VERSION]
    assert digests_by_chunker == expected_digests, CHANGED_OUTPUT_MESSAGE
