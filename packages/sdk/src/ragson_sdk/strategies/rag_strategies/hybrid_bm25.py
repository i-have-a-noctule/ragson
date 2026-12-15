from ragson_sdk.strategies.base import RetrieveAndAnswerStrategy
from ragson_sdk.strategies.pipeline import (
    ANSWER,
    BM25,
    BM25_WORD_SPLIT_LIMIT,
    HYBRID_FUSION,
    SELECT,
    VECTOR,
    with_parameters,
)


class HybridBM25RAGStrategy(RetrieveAndAnswerStrategy):
    name = "hybrid_bm25"
    label = "Hybrid BM25"
    short_label = "Hybrid"
    description = f"Vector and BM25 results fused into one ranking. {BM25_WORD_SPLIT_LIMIT}"
    pipeline = (
        (
            with_parameters(VECTOR, "retriever_candidate_count", *VECTOR.parameter_names),
            with_parameters(BM25, "retriever_candidate_count", *BM25.parameter_names),
        ),
        (HYBRID_FUSION,),
        (SELECT,),
        (ANSWER,),
    )
