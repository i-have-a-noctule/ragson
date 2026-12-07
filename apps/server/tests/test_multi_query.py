from typing import override

from rag_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from rag_sdk.fusion.schemas import RankFusionConfig
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.query_transformation.transformers.multi_query import MultiQueryTransformer
from rag_sdk.retrieval.retrievers.transformed_query import TransformedQueryRetriever
from rag_sdk.retrieval.retrievers.vector import VectorRetriever
from rag_sdk.retrieval.schemas import (
    QueryExpansionDetails,
    RetrievalRequest,
    TransformedQueryConfig,
)
from rag_sdk.testing.language_models import FakeLanguageModel
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_ingested_harness


class ProseLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content="lo siento, no puedo")


def test_query_expansion_falls_back_to_original_query_on_prose(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = TransformedQueryRetriever(
        transformer=MultiQueryTransformer(language_model=ProseLanguageModel()),
        base_retriever=VectorRetriever(
            embedding_model=harness.embedding_model, vector_store=harness.vector_store
        ),
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        config=TransformedQueryConfig(variant_count=3, candidate_count_per_query=5),
    )

    result = retriever.retrieve(
        RetrievalRequest(
            query="query original", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=3
        )
    )

    assert isinstance(result.details, QueryExpansionDetails)
    assert result.details.variants == ()
    assert [ranked.label for ranked in result.details.fusion.ranked_lists] == ["query original"]
    assert result.chunks
