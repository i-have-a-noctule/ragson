from rag_sdk.strategies.base import RetrieveAndAnswerStrategy
from rag_sdk.strategies.pipeline import ANSWER, BM25, FUSION, SELECT, VECTOR, with_parameters


class HybridBM25RAGStrategy(RetrieveAndAnswerStrategy):
    name = "hybrid_bm25"
    label = "Hybrid BM25"
    short_label = "Hybrid"
    description = "Vector and BM25 results fused with reciprocal rank fusion."
    pipeline = (
        (
            with_parameters(VECTOR, "retriever_candidate_count"),
            with_parameters(BM25, "retriever_candidate_count", *BM25.parameter_names),
        ),
        (FUSION,),
        (SELECT,),
        (ANSWER,),
    )
