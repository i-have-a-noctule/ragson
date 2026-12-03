from datetime import UTC, datetime, timedelta

from rag_sdk.chunking.schemas import ChunkingConfig, FixedSizeChunking, WholeDocumentChunking
from rag_sdk.ingestion.fingerprint import source_fingerprint
from rag_sdk.ingestion.schemas import SourceFingerprint
from rag_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle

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
    embedding_model: str = EMBEDDING_MODEL,
) -> SourceFingerprint:
    return source_fingerprint(
        knowledge_bundle,
        chunking=chunking,
        embedding_model=embedding_model,
        embedding_provider_type=EMBEDDING_PROVIDER_TYPE,
        now=NOW,
    )


def test_same_inputs_in_any_concept_order_give_the_same_fingerprint():
    first, second = concept("a.md", "hash-a"), concept("b.md", "hash-b")

    assert fingerprint_of(bundle(first, second)) == fingerprint_of(bundle(second, first))


def test_a_changed_file_chunking_or_model_changes_the_fingerprint():
    original = bundle(concept("a.md", "hash-a"))
    original_digest = fingerprint_of(original).digest

    assert fingerprint_of(bundle(concept("a.md", "hash-a-edited"))).digest != original_digest
    assert fingerprint_of(original, chunking=FixedSizeChunking()).digest != original_digest
    assert fingerprint_of(original, embedding_model="other-model").digest != original_digest


def test_fingerprint_expires_when_the_next_concept_turns_stale():
    next_stale = NOW + timedelta(days=1)
    knowledge_bundle = bundle(
        concept("past.md", "hash-past", stale_after=NOW - timedelta(days=1)),
        concept("later.md", "hash-later", stale_after=NOW + timedelta(days=5)),
        concept("next.md", "hash-next", stale_after=next_stale),
        concept("never.md", "hash-never"),
    )

    assert fingerprint_of(knowledge_bundle).expires_at == next_stale
