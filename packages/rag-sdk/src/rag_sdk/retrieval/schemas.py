from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import Field

from rag_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from rag_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel, ModelUsage

DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT = 60
DEFAULT_BM25_TERM_FREQUENCY_SATURATION = 1.2
DEFAULT_BM25_LENGTH_NORMALIZATION = 0.75
DEFAULT_GRAPH_SEED_CHUNK_COUNT = 5
DEFAULT_GRAPH_MAX_HOPS = 1
DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY = 0.5
DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES = 32


class RetrieverName(StrEnum):
    VECTOR = "vector"
    BM25 = "bm25"
    HYBRID = "hybrid"
    GRAPH = "graph"
    QUERY_EXPANSION = "query_expansion"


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


class FusionDetails(FrozenModel):
    kind: Literal["fusion"] = "fusion"
    smoothing_constant: int
    ranked_lists: tuple[RankedList, ...]


class QueryExpansionDetails(FrozenModel):
    kind: Literal["query_expansion"] = "query_expansion"
    requested_variants: int
    variants: tuple[str, ...]
    fusion: FusionDetails


class GraphExpansionDetails(FrozenModel):
    kind: Literal["graph_expansion"] = "graph_expansion"
    seed_paths: tuple[str, ...]
    expanded_nodes: int
    links: int
    max_hops: int
    neighbor_score_decay: float


class KnowledgeBaseExpansion(FrozenModel):
    seed_paths: tuple[str, ...]
    nodes: int
    links: int


RetrievalDetails = Annotated[
    FusionDetails | QueryExpansionDetails | GraphExpansionDetails, Field(discriminator="kind")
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
    details: RetrievalDetails | None = None
    usage: ModelUsage = ModelUsage()


class BM25Config(FrozenModel):
    term_frequency_saturation: float = Field(default=DEFAULT_BM25_TERM_FREQUENCY_SATURATION, ge=0)
    length_normalization: float = Field(default=DEFAULT_BM25_LENGTH_NORMALIZATION, ge=0, le=1)


class HybridRetrievalConfig(FrozenModel):
    rank_fusion_smoothing_constant: int = Field(
        default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0
    )
    candidate_count_per_retriever: int | None = Field(default=None, gt=0)


class GraphRetrievalConfig(FrozenModel):
    seed_chunk_count_per_knowledge_base: int = Field(default=DEFAULT_GRAPH_SEED_CHUNK_COUNT, gt=0)
    max_hops: int = Field(default=DEFAULT_GRAPH_MAX_HOPS, ge=0)
    neighbor_score_decay: float = Field(default=DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY, gt=0, le=1)


class QueryExpansionConfig(FrozenModel):
    variant_count: int = Field(gt=0)
    include_original_query: bool = True
    candidate_count_per_query: int = Field(gt=0)
    rank_fusion_smoothing_constant: int = Field(
        default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0
    )


class LexicalIndexKey(FrozenModel):
    collection: str
    ingested_at: datetime
    config: BM25Config
