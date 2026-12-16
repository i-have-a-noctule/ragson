import json
from datetime import UTC, datetime, timedelta
from hashlib import sha256

from ragson_sdk.chunking.schemas import (
    CHUNKING_ALGORITHM_VERSION,
    ChunkingConfig,
    FixedSizeChunking,
    WholeDocumentChunking,
)
from ragson_sdk.ingestion.fingerprint import source_fingerprint
from ragson_sdk.ingestion.index_options import (
    DocumentParserName,
    IndexOptions,
    VectorQuantization,
)
from ragson_sdk.ingestion.schemas import SourceFingerprint
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.vector_stores.schemas import CURRENT_RECORD_FORMAT_VERSION

NOW = datetime(2026, 10, 26, tzinfo=UTC)
EMBEDDING_MODEL = "fake-embedding-model"
EMBEDDING_PROVIDER_TYPE = "fake"


def concept(path: str, content_hash: str, stale_after: datetime | None = None) -> ConceptDoc:
    return ConceptDoc(
        path=path,
        concept_type="concept",
        title=path,
        body="body",
        content_hash=content_hash,
        stale_after=stale_after,
    )


def bundle(*concepts: ConceptDoc) -> KnowledgeBundle:
    return KnowledgeBundle(knowledge_base_id="demo", concepts=concepts, links=())


def fingerprint_of(
    knowledge_bundle: KnowledgeBundle,
    *,
    chunking: ChunkingConfig = WholeDocumentChunking(),
    options: IndexOptions = IndexOptions(),
    embedding_model: str = EMBEDDING_MODEL,
) -> SourceFingerprint:
    return source_fingerprint(
        knowledge_bundle,
        chunking=chunking,
        options=options,
        embedding_model=embedding_model,
        embedding_provider_type=EMBEDDING_PROVIDER_TYPE,
        now=NOW,
    )


def test_same_inputs_in_any_concept_order_give_the_same_fingerprint():
    first, second = concept("a.md", "hash-a"), concept("b.md", "hash-b")

    assert fingerprint_of(bundle(first, second)) == fingerprint_of(bundle(second, first))


def test_each_changed_index_option_changes_the_fingerprint():
    original = bundle(concept("a.md", "hash-a"))
    digests = {
        fingerprint_of(original, options=options).digest
        for options in (
            IndexOptions(),
            IndexOptions(parser=DocumentParserName.DOCLING),
            IndexOptions(parser=DocumentParserName.DOCLING, parser_model="easyocr"),
            IndexOptions(embedding_dimensions=512),
            IndexOptions(quantization=VectorQuantization.INT8),
        )
    }

    assert IndexOptions().changed() == {}
    assert len(digests) == 5


def test_a_changed_file_chunking_or_model_changes_the_fingerprint():
    original = bundle(concept("a.md", "hash-a"))
    original_digest = fingerprint_of(original).digest

    assert fingerprint_of(bundle(concept("a.md", "hash-a-edited"))).digest != original_digest
    assert fingerprint_of(original, chunking=FixedSizeChunking()).digest != original_digest
    assert fingerprint_of(original, embedding_model="other-model").digest != original_digest
    rows_as_text = WholeDocumentChunking(tabular_strategy=TabularStrategy.ROWS_AS_TEXT)
    assert fingerprint_of(original, chunking=rows_as_text).digest != original_digest


def test_the_default_table_strategy_keeps_the_fingerprint_of_an_index_built_before_it():
    knowledge_bundle = bundle(concept("a.md", "hash-a"))
    inputs_before_the_strategy = {
        "concepts": [["a.md", "hash-a"]],
        "chunking": {"chunker": "whole_doc", "include_breadcrumb": False},
        "embedding_model": EMBEDDING_MODEL,
        "embedding_provider_type": EMBEDDING_PROVIDER_TYPE,
        "record_format_version": CURRENT_RECORD_FORMAT_VERSION,
        "chunking_algorithm_version": CHUNKING_ALGORITHM_VERSION,
    }
    digest_before = sha256(json.dumps(inputs_before_the_strategy, sort_keys=True).encode())

    assert fingerprint_of(knowledge_bundle).digest == digest_before.hexdigest()


def test_fingerprint_expires_when_the_next_concept_turns_stale():
    next_stale = NOW + timedelta(days=1)
    knowledge_bundle = bundle(
        concept("past.md", "hash-past", stale_after=NOW - timedelta(days=1)),
        concept("later.md", "hash-later", stale_after=NOW + timedelta(days=5)),
        concept("next.md", "hash-next", stale_after=next_stale),
        concept("never.md", "hash-never"),
    )

    assert fingerprint_of(knowledge_bundle).expires_at == next_stale
