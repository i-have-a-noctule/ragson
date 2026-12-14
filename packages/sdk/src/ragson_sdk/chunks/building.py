from datetime import UTC, datetime
from hashlib import sha256

from ragson_sdk.chunks.schemas import (
    Chunk,
    ChunkSignals,
    ConceptAttributes,
    ParentPassage,
    RetrievedChunk,
)
from ragson_sdk.knowledge.schemas import ConceptDoc


def concept_attributes_of(concept: ConceptDoc) -> ConceptAttributes:
    return ConceptAttributes(
        title=concept.title,
        concept_type=concept.concept_type,
        status=concept.status,
        trust_tier=concept.trust_tier,
        tags=concept.tags,
        source_ids=tuple(source.id or source.resource for source in concept.sources),
        stale_after=concept.stale_after,
        is_stale=concept.is_stale(now=datetime.now(UTC)),
    )


def text_content_hash(text: str) -> str:
    return sha256(text.encode("utf-8")).hexdigest()


def chunk_content_hash(search_text: str, parent: ParentPassage | None) -> str:
    """Covers all that a build stores of a chunk, so a changed neighbour or context is a change."""
    return text_content_hash(search_text if parent is None else f"{search_text}\n{parent.text}")


def with_context(chunk: Chunk, context: str | None) -> Chunk:
    contextual = chunk.model_copy(update={"context": context})
    content_hash = chunk_content_hash(contextual.search_text, contextual.parent)
    return contextual.model_copy(update={"content_hash": content_hash})


def retrieved(chunk: Chunk, *, score: float, signals: ChunkSignals | None = None) -> RetrievedChunk:
    return RetrievedChunk(
        **chunk.model_dump(exclude={"concept"}),
        concept=chunk.concept,
        score=score,
        signals=signals or ChunkSignals(),
    )


# chunk_id is unique only within a knowledge base; queries can span several.
ChunkIdentity = tuple[str, str]


def chunk_identity(chunk: Chunk) -> ChunkIdentity:
    return (chunk.knowledge_base_id, chunk.chunk_id)
