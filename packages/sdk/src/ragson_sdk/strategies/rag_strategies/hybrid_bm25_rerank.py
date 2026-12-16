from ragson_sdk.strategies.base import RerankAndAnswerStrategy
from ragson_sdk.strategies.pipeline import (
    ANSWER,
    BM25_WORD_SPLIT_LIMIT,
    HYBRID_BM25,
    HYBRID_FUSION,
    HYBRID_VECTOR,
    SELECT,
    ModelCallSpec,
    PipelineStageSpec,
)

RERANK = PipelineStageSpec(
    id="rerank",
    label="Rerank",
    kind="scoring",
    model_call=ModelCallSpec(
        role="once", does="Scores every fused candidate against the query and reorders them."
    ),
    parameter_names=("reranker", "rerank_candidate_count"),
)


class HybridBM25RerankRAGStrategy(RerankAndAnswerStrategy):
    name = "hybrid_bm25_rerank"
    label = "Hybrid + rerank"
    short_label = "Rerank"
    description = (
        "Hybrid candidates, reordered by a rerank model or a decision model. "
        f"{BM25_WORD_SPLIT_LIMIT}"
    )
    pipeline = ((HYBRID_VECTOR, HYBRID_BM25), (HYBRID_FUSION,), (RERANK,), (SELECT,), (ANSWER,))
