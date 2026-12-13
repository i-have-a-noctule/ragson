from datetime import UTC, datetime
from typing import ClassVar, override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType, EmbeddingModelName
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.metrics.context import QuestionContextSimilarity
from ragson_sdk.evaluation.schemas import AnswerEvaluationRequest
from ragson_sdk.strategies.schemas import RAGResult, TokenUsage
from ragson_sdk.testing.evaluation import FakeHallucinationDetector

EMBEDDING_USAGE = ModelUsage(prompt_tokens=4, cost_usd=0.5)


class OppositeEmbeddingModel(EmbeddingModel):
    """Embeds every query opposite to every passage, and bills each call."""

    name: ClassVar[EmbeddingModelName] = EmbeddingModelName.LITELLM

    def __init__(self) -> None:
        super().__init__(batch_size=8)

    @property
    @override
    def model_name(self) -> str:
        return "opposite-embeddings"

    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        direction = 1.0 if input_type == "query" else -1.0
        return EmbeddingBatch(vectors=tuple((direction, 0.0) for _ in texts), usage=EMBEDDING_USAGE)


def make_result() -> RAGResult:
    return RAGResult(
        strategy="simple",
        query="How many vacation days?",
        knowledge_base_ids=("docs",),
        answer="26 days.",
        chunks=(
            RetrievedChunk(
                chunk_id="pto::0",
                knowledge_base_id="docs",
                concept_path="policies/pto.md",
                ordinal=0,
                text="Employees receive 26 vacation days.",
                content_hash="pto",
                score=1.0,
            ),
        ),
        trace=(),
        token_usage=TokenUsage(),
        latency_ms=1.0,
        model="fake-chat",
        created_at=datetime.now(UTC),
    )


async def test_an_opposite_passage_scores_zero_similarity_and_its_embeddings_are_billed():
    evaluator = AnswerEvaluator(
        hallucination_detector=FakeHallucinationDetector(),
        embedding_model=OppositeEmbeddingModel(),
        judge=None,
        metrics=(QuestionContextSimilarity(),),
        gates=(),
    )

    evaluation = await evaluator.evaluate(AnswerEvaluationRequest(result=make_result()))

    assert evaluation.reference_free_metrics["question_context_similarity"] == 0.0
    assert evaluation.context_similarity_usage == EMBEDDING_USAGE.plus(EMBEDDING_USAGE)
