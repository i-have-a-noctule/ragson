import json
import time
from typing import override

from rag_sdk.core.latency import recording_latency
from rag_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from rag_sdk.fusion.fusers.reciprocal_rank import ReciprocalRankFusion
from rag_sdk.fusion.schemas import RankFusionConfig
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.query_transformation.schemas import TransformRequest
from rag_sdk.query_transformation.transformers.multi_query import MultiQueryTransformer
from rag_sdk.retrieval.retrievers.transformed_query import TransformedQueryRetriever
from rag_sdk.retrieval.retrievers.vector import VectorRetriever
from rag_sdk.retrieval.schemas import (
    QueryExpansionDetails,
    RetrievalRequest,
    TransformedQueryConfig,
)
from rag_sdk.testing.embeddings import FakeEmbeddingModel
from rag_sdk.testing.language_models import FakeLanguageModel
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_ingested_harness


class ProseLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content="lo siento, no puedo")


EMBEDDING_CALL_SECONDS = 0.06
VARIANT_COUNT = 4


class VariantLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(
            content=json.dumps([f"variant {number}" for number in range(VARIANT_COUNT)])
        )


class SlowEmbeddingModel(FakeEmbeddingModel):
    @override
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        time.sleep(EMBEDDING_CALL_SECONDS)
        return super()._embed_batch(texts, input_type)


def test_query_expansion_searches_its_variants_at_the_same_time(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = TransformedQueryRetriever(
        transformer=MultiQueryTransformer(language_model=VariantLanguageModel()),
        base_retriever=VectorRetriever(
            embedding_model=SlowEmbeddingModel(), vector_store=harness.vector_store
        ),
        rank_fusion=ReciprocalRankFusion(config=RankFusionConfig()),
        config=TransformedQueryConfig(variant_count=VARIANT_COUNT, candidate_count_per_query=5),
    )

    with recording_latency() as recorder:
        result = retriever.retrieve(
            RetrievalRequest(
                query="query original", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=3
            )
        )

    assert isinstance(result.details, QueryExpansionDetails)
    assert len(result.details.fusion.ranked_lists) == VARIANT_COUNT + 1
    serial_embedding_ms = (VARIANT_COUNT + 1) * EMBEDDING_CALL_SECONDS * 1000
    assert recorder.breakdown()["query_embedding"] < serial_embedding_ms / 2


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


class FloodingLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content=json.dumps([f"variant {number}" for number in range(50)]))


def test_query_expansion_keeps_only_the_requested_variants():
    transformer = MultiQueryTransformer(language_model=FloodingLanguageModel())

    variants = transformer.transform(TransformRequest(query="query original", variant_count=3))

    assert variants.queries == ("variant 0", "variant 1", "variant 2")
