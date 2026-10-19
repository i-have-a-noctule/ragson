from datetime import datetime
from typing import Literal

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel, Score
from rag_sdk.knowledge.schemas import DEFAULT_CONCEPT_STATUS, TrustTier

EvidenceVerdict = Literal["relevant", "irrelevant", "unjudged"]
AgentToolName = Literal["search", "read_concept", "follow_links"]


class ConceptAttributes(FrozenModel):
    title: str | None = None
    concept_type: str | None = None
    status: str = DEFAULT_CONCEPT_STATUS
    trust_tier: TrustTier = "unverified"
    tags: tuple[str, ...] = ()
    source_ids: tuple[str, ...] = ()
    stale_after: datetime | None = None
    is_stale: bool = False


class Chunk(FrozenModel):
    chunk_id: str
    knowledge_base_id: str
    concept_path: str
    ordinal: int = Field(ge=0)
    heading_path: str | None = None
    text: str
    content_hash: str
    concept: ConceptAttributes = ConceptAttributes()


class ChunkSignals(FrozenModel):
    retrieval_score: Score | None = None
    graph_hops: int | None = Field(default=None, ge=0)
    evidence_verdict: EvidenceVerdict | None = None
    evidence_reason: str | None = None
    ranking_fallback: bool = False
    found_by: AgentToolName | None = None


class RetrievedChunk(Chunk):
    score: Score
    signals: ChunkSignals = ChunkSignals()
