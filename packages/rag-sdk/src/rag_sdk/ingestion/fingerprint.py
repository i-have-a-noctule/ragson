import json
from datetime import datetime
from hashlib import sha256

from rag_sdk.chunking.schemas import CHUNKING_ALGORITHM_VERSION, ChunkingConfig
from rag_sdk.ingestion.schemas import SourceFingerprint
from rag_sdk.knowledge.schemas import KnowledgeBundle
from rag_sdk.vector_stores.schemas import CURRENT_RECORD_FORMAT_VERSION


def source_fingerprint(
    bundle: KnowledgeBundle,
    *,
    chunking: ChunkingConfig,
    embedding_model: str,
    embedding_provider_type: str,
    now: datetime,
) -> SourceFingerprint:
    fingerprint_inputs = {
        "concepts": sorted((concept.path, concept.content_hash) for concept in bundle.concepts),
        "chunking": chunking.model_dump(mode="json"),
        "embedding_model": embedding_model,
        "embedding_provider_type": embedding_provider_type,
        "record_format_version": CURRENT_RECORD_FORMAT_VERSION,
        "chunking_algorithm_version": CHUNKING_ALGORITHM_VERSION,
    }
    # Stored records carry is_stale as of ingest time, so the fingerprint expires when the
    # next concept turns stale.
    upcoming_stale_dates = [
        concept.stale_after
        for concept in bundle.concepts
        if concept.stale_after is not None and concept.stale_after > now
    ]
    return SourceFingerprint(
        digest=sha256(json.dumps(fingerprint_inputs, sort_keys=True).encode()).hexdigest(),
        expires_at=min(upcoming_stale_dates, default=None),
    )
