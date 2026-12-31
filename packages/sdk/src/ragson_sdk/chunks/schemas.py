from datetime import datetime
from typing import Literal, Self

from pydantic import Field, model_validator

from ragson_sdk.core.schemas import FrozenModel, Score
from ragson_sdk.knowledge.schemas import DEFAULT_CONCEPT_STATUS, TrustTier

EvidenceVerdict = Literal["relevant", "irrelevant", "unjudged"]
SEARCH_CONTEXT_SEPARATOR = "\n\n"
AgentToolName = Literal[
    "grep",
    "glob",
    "read_file",
    "follow_links",
    "read_document",
    "query_table",
    # Only in runs saved before Just grep replaced the hybrid search of the agent.
    "search",
    "read_concept",
]


class ConceptAttributes(FrozenModel):
    title: str | None = None
    concept_type: str | None = None
    status: str = DEFAULT_CONCEPT_STATUS
    trust_tier: TrustTier = "unverified"
    tags: tuple[str, ...] = ()
    source_ids: tuple[str, ...] = ()
    stale_after: datetime | None = None
    is_stale: bool = False


def root_folder_of(concept_path: str) -> str:
    """The first folder of a bundle path; a file at the root of the bundle has none."""
    root_folder, separator, _ = concept_path.partition("/")
    return root_folder if separator else ""


# A chunk passes when its concept meets every set constraint; within a tuple, any value matches.
class ConceptFilter(FrozenModel):
    concept_types: tuple[str, ...] = ()
    tags: tuple[str, ...] = ()
    statuses: tuple[str, ...] = ()
    trust_tiers: tuple[TrustTier, ...] = ()
    root_folders: tuple[str, ...] = ()
    exclude_stale: bool = False

    @model_validator(mode="after")
    def constrains_something(self) -> Self:
        has_value_constraint = bool(
            self.concept_types
            or self.tags
            or self.statuses
            or self.trust_tiers
            or self.root_folders
        )
        if not (has_value_constraint or self.exclude_stale):
            raise ValueError("a concept filter needs at least one constraint")
        return self

    def matches(self, chunk: "Chunk", *, now: datetime) -> bool:
        return self.allows(chunk.concept, chunk.concept_path, now=now)

    def allows(self, concept: ConceptAttributes, concept_path: str, *, now: datetime) -> bool:
        return (
            _allows(self.concept_types, concept.concept_type)
            and _allows(self.statuses, concept.status)
            and _allows(self.trust_tiers, concept.trust_tier)
            and _allows(self.root_folders, root_folder_of(concept_path))
            and (not self.tags or not set(self.tags).isdisjoint(concept.tags))
            and not (self.exclude_stale and is_stale_at(concept, now=now))
        )


class KnowledgeBaseVocabulary(FrozenModel):
    """The metadata values a knowledge base holds, so a model can filter by real values only."""

    concept_types: tuple[str, ...] = ()
    tags: tuple[str, ...] = ()
    statuses: tuple[str, ...] = ()
    trust_tiers: tuple[TrustTier, ...] = ()
    root_folders: tuple[str, ...] = ()

    def values_by_field(self) -> dict[str, tuple[str, ...]]:
        return {
            "concept_types": self.concept_types,
            "tags": self.tags,
            "statuses": self.statuses,
            "trust_tiers": self.trust_tiers,
            "root_folders": self.root_folders,
        }


def is_stale_at(concept: ConceptAttributes, *, now: datetime) -> bool:
    return concept.stale_after is not None and now >= concept.stale_after


def _allows(allowed_values: tuple[str, ...], value: str | None) -> bool:
    return not allowed_values or value in allowed_values


class ParentPassage(FrozenModel):
    """The larger text around a chunk, and the chunks it covers, both ends included."""

    text: str
    first_ordinal: int = Field(ge=0)
    last_ordinal: int = Field(ge=0)


class Chunk(FrozenModel):
    chunk_id: str
    knowledge_base_id: str
    concept_path: str
    ordinal: int = Field(ge=0)
    heading_path: str | None = None
    breadcrumb: str | None = None
    text: str
    content_hash: str
    concept: ConceptAttributes = ConceptAttributes()
    parent: ParentPassage | None = None
    # A model writes it at build time. Only the search reads it, never the answer model.
    context: str | None = None

    @property
    def search_text(self) -> str:
        return f"{self.context}{SEARCH_CONTEXT_SEPARATOR}{self.text}" if self.context else self.text


class ChunkSignals(FrozenModel):
    retrieval_score: Score | None = None
    graph_hops: int | None = Field(default=None, ge=0)
    evidence_verdict: EvidenceVerdict | None = None
    evidence_reason: str | None = None
    ranking_fallback: bool = False
    found_by: AgentToolName | None = None
    # The chunk the search matched, set only when the text of the passage is its parent.
    matched_text: str | None = None
    # The facts of the question that the passage holds, set by the entity graph search.
    facts: tuple[str, ...] = ()


class RetrievedChunk(Chunk):
    score: Score
    signals: ChunkSignals = ChunkSignals()
