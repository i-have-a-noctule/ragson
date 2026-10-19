from rag_sdk.strategies.base import RerankAndAnswerStrategy


class HybridBM25RerankRAGStrategy(RerankAndAnswerStrategy):
    name = "hybrid_bm25_rerank"
    rerank_step_name = "rerank.llm"
