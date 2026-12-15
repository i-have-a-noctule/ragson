import json
from datetime import datetime
from hashlib import sha256

from pydantic import JsonValue

from ragson_sdk.chunking.schemas import (
    CHUNKING_ALGORITHM_VERSION,
    ChunkContextMode,
    ChunkingConfig,
)
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.schemas import SourceFingerprint
from ragson_sdk.knowledge.schemas import KnowledgeBundle
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.vector_stores.schemas import CURRENT_RECORD_FORMAT_VERSION


def _chunking_inputs(chunking: ChunkingConfig) -> dict[str, JsonValue]:
    # A field at its default stays out, so indexes built before the field keep their digest.
    default_fields: set[str] = set()
    if chunking.tabular_strategy is TabularStrategy.TABLE_PROFILES:
        default_fields.add("tabular_strategy")
    if chunking.chunk_context is ChunkContextMode.NONE:
        default_fields.add("chunk_context")
    return chunking.model_dump(mode="json", exclude=default_fields)


def source_fingerprint(
    bundle: KnowledgeBundle,
    *,
    chunking: ChunkingConfig,
    options: IndexOptions,
    embedding_model: str,
    embedding_provider_type: str,
    now: datetime,
) -> SourceFingerprint:
    fingerprint_inputs: dict[str, object] = {
        "concepts": sorted((concept.path, concept.content_hash) for concept in bundle.concepts),
        "chunking": _chunking_inputs(chunking),
        "embedding_model": embedding_model,
        "embedding_provider_type": embedding_provider_type,
        "record_format_version": CURRENT_RECORD_FORMAT_VERSION,
        "chunking_algorithm_version": CHUNKING_ALGORITHM_VERSION,
    }
    # Left out at the defaults, so an index built before the options keeps its digest.
    if changed_options := options.changed():
        fingerprint_inputs["options"] = changed_options
    return SourceFingerprint(
        digest=sha256(json.dumps(fingerprint_inputs, sort_keys=True).encode()).hexdigest(),
        expires_at=_next_concept_stale_after(bundle, now=now),
    )


def _next_concept_stale_after(bundle: KnowledgeBundle, *, now: datetime) -> datetime | None:
    upcoming_stale_dates = [
        concept.stale_after
        for concept in bundle.concepts
        if concept.stale_after is not None and concept.stale_after > now
    ]
    return min(upcoming_stale_dates, default=None)
