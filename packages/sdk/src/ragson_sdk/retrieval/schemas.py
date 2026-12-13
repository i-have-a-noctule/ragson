from enum import StrEnum
from typing import Annotated, Literal

from pydantic import Field, NonNegativeFloat

from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel, ModelUsage
from ragson_sdk.fusion.schemas import RankFusionName
from ragson_sdk.query_enrichment.schemas import EnrichmentOutcome

DEFAULT_GRAPH_SEED_CHUNK_COUNT = 4
DEFAULT_GRAPH_MAX_HOPS = 1
DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY = 0.5


class RetrieverName(StrEnum):
    VECTOR = "vector"
    BM25 = "bm25"
    HYBRID = "hybrid"
    GRAPH = "graph"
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


class EnrichmentDetails(FrozenModel):
    kind: Literal["enrichment"] = "enrichment"
    outcome: EnrichmentOutcome
    base_retriever: RetrieverName
    route_widened: bool = False
    base: FusionDetails | GraphExpansionDetails | None = None
    fusion: FusionDetails | None = None
    # The details of each search query before the outer fusion, in the order of its lists.
    query_bases: tuple[FusionDetails | GraphExpansionDetails | None, ...] = ()


class KnowledgeBaseExpansion(FrozenModel):
    seed_paths: tuple[str, ...]
    nodes: int
    links: int


RetrievalDetails = Annotated[
    FusionDetails | GraphExpansionDetails | EnrichmentDetails, Field(discriminator="kind")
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
    retriever_weights: tuple[NonNegativeFloat, ...] | None = None


class GraphRetrievalConfig(FrozenModel):
    seed_chunk_count_per_knowledge_base: int = Field(default=DEFAULT_GRAPH_SEED_CHUNK_COUNT, gt=0)
    max_hops: int = Field(default=DEFAULT_GRAPH_MAX_HOPS, ge=0)
    neighbor_score_decay: float = Field(default=DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY, gt=0, le=1)
