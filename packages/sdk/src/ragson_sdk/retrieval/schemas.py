from enum import StrEnum
from typing import Annotated, Literal

from pydantic import Field, NonNegativeFloat, PositiveInt

from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel, ModelUsage, Score
from ragson_sdk.fusion.schemas import RankFusionName
from ragson_sdk.query_enrichment.schemas import EnrichmentOutcome

DEFAULT_GRAPH_SEED_CHUNK_COUNT = 4
DEFAULT_GRAPH_MAX_HOPS = 1
DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY = 0.5
DEFAULT_LINKED_FACT_COUNT = 5
DEFAULT_DAMPING = 0.5
DEFAULT_PASSAGE_SEED_WEIGHT = 0.05


class RetrieverName(StrEnum):
    VECTOR = "vector"
    BM25 = "bm25"
    HYBRID = "hybrid"
    GRAPH = "graph"
    ENTITY_GRAPH = "entity_graph"
    ENRICHED = "enriched"


class RetrievalRequest(FrozenModel):
    query: str = Field(min_length=1)
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    top_k: int = Field(gt=0)
    index_id: str = DEFAULT_INDEX_ID
    concept_filter: ConceptFilter | None = None


class RankedList(FrozenModel):
    label: str
    top_k: int
    chunks: tuple[RetrievedChunk, ...]
    latency_ms: float
    weight: float | None = None


class FusionDetails(FrozenModel):
    kind: Literal["fusion"] = "fusion"
    method: RankFusionName = RankFusionName.RECIPROCAL_RANK
    smoothing_constant: int | None = None
    ranked_lists: tuple[RankedList, ...]
    latency_ms: float


class GraphExpansionDetails(FrozenModel):
    kind: Literal["graph_expansion"] = "graph_expansion"
    seed_paths: tuple[str, ...]
    expanded_nodes: int
    links: int
    max_hops: int
    neighbor_score_decay: float
    seed_latency_ms: float
    expansion_latency_ms: float


class LinkedFact(FrozenModel):
    text: str
    score: Score


class EntityGraphDetails(FrozenModel):
    kind: Literal["entity_graph"] = "entity_graph"
    # The facts nearest to the question, then the ones that the filter kept.
    linked_facts: tuple[LinkedFact, ...]
    kept_facts: tuple[str, ...]
    # No fact helped, so the passages come from the vector search alone.
    used_dense_fallback: bool
    entities: int = 0
    edges: int = 0
    link_latency_ms: float
    # None when the filter is off or had no fact to read.
    filter_latency_ms: float | None = None
    filter_model: str | None = None
    filter_usage: ModelUsage = ModelUsage()
    rank_latency_ms: float


# What one search query did, before the fusion of every query of an enriched plan.
SearchDetails = FusionDetails | GraphExpansionDetails | EntityGraphDetails


class EnrichmentDetails(FrozenModel):
    kind: Literal["enrichment"] = "enrichment"
    outcome: EnrichmentOutcome
    base_retriever: RetrieverName
    route_widened: bool = False
    base: SearchDetails | None = None
    fusion: FusionDetails | None = None
    # The details of each search query before the outer fusion, in the order of its lists.
    query_bases: tuple[SearchDetails | None, ...] = ()


class KnowledgeBaseExpansion(FrozenModel):
    seed_paths: tuple[str, ...]
    nodes: int
    links: int


RetrievalDetails = Annotated[
    SearchDetails | EnrichmentDetails,
    Field(discriminator="kind"),
]


class Ranking(FrozenModel):
    candidates: tuple[RetrievedChunk, ...]
    details: RetrievalDetails | None = None
    usage: ModelUsage = ModelUsage()


class RetrievalResult(FrozenModel):
    retriever: RetrieverName
    top_k: int
    chunks: tuple[RetrievedChunk, ...]
    candidates: tuple[RetrievedChunk, ...]
    latency_ms: float
    details: RetrievalDetails | None = None
    usage: ModelUsage = ModelUsage()


class HybridRetrievalConfig(FrozenModel):
    candidate_count_per_retriever: int | None = Field(default=None, gt=0)
    # One depth per retriever, in retriever order; wins over candidate_count_per_retriever.
    candidate_counts_per_retriever: tuple[PositiveInt, ...] | None = None
    retriever_weights: tuple[NonNegativeFloat, ...] | None = None


class GraphRetrievalConfig(FrozenModel):
    seed_chunk_count_per_knowledge_base: int = Field(default=DEFAULT_GRAPH_SEED_CHUNK_COUNT, gt=0)
    max_hops: int = Field(default=DEFAULT_GRAPH_MAX_HOPS, ge=0)
    neighbor_score_decay: float = Field(default=DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY, gt=0, le=1)


class EntityGraphRetrievalConfig(FrozenModel):
    linked_fact_count: int = Field(default=DEFAULT_LINKED_FACT_COUNT, gt=0)
    damping: float = Field(default=DEFAULT_DAMPING, gt=0, lt=1)
    passage_seed_weight: float = Field(default=DEFAULT_PASSAGE_SEED_WEIGHT, ge=0, le=1)
    rescores_quantized: bool = True
