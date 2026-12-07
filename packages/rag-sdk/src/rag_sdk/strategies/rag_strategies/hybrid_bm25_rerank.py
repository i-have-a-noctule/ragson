from rag_sdk.strategies.base import RerankAndAnswerStrategy
from rag_sdk.strategies.pipeline import (
    ANSWER,
    BM25,
    FUSION,
    SELECT,
    VECTOR,
    ModelCallSpec,
    PipelineStageSpec,
)

LLM_RERANK = PipelineStageSpec(
    id="rerank",
    label="LLM rerank",
    kind="scoring",
    model_call=ModelCallSpec(
        role="once", does="Reads the fused candidates together and reorders them."
    ),
    parameter_names=("rerank_candidate_count",),
)


class HybridBM25RerankRAGStrategy(RerankAndAnswerStrategy):
    name = "hybrid_bm25_rerank"
    label = "Hybrid + rerank"
    short_label = "Rerank"
    description = "Hybrid candidates, reordered by an LLM listwise reranker."
    pipeline = ((VECTOR, BM25), (FUSION,), (LLM_RERANK,), (SELECT,), (ANSWER,))
    rerank_step_name = "rerank.llm"
