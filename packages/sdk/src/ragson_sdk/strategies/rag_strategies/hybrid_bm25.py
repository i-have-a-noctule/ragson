from ragson_sdk.strategies.base import RetrieveAndAnswerStrategy
from ragson_sdk.strategies.pipeline import (
    ANSWER,
    BM25_WORD_SPLIT_LIMIT,
    HYBRID_BM25,
    HYBRID_FUSION,
    HYBRID_VECTOR,
    SELECT,
    with_parameters,
)


class HybridBM25RAGStrategy(RetrieveAndAnswerStrategy):
    name = "hybrid_bm25"
    label = "Hybrid BM25"
    short_label = "Hybrid"
    description = f"Vector and BM25 results fused into one ranking. {BM25_WORD_SPLIT_LIMIT}"
    pipeline = (
        (
            with_parameters(
                HYBRID_VECTOR, "retriever_candidate_count", *HYBRID_VECTOR.parameter_names
            ),
            with_parameters(HYBRID_BM25, "retriever_candidate_count", *HYBRID_BM25.parameter_names),
        ),
        (HYBRID_FUSION,),
        (SELECT,),
        (ANSWER,),
    )
