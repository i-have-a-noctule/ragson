from rag_sdk.strategies.base import RetrieveAndAnswerStrategy


class HybridBM25RAGStrategy(RetrieveAndAnswerStrategy):
    name = "hybrid_bm25"
