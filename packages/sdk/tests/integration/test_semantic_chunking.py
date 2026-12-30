"""Semantic chunking with real embedding calls.

Catches:
- a cut in the middle of a topic, or no cut between two topics
- a chunk over the limit of the user, which an embedding model refuses
"""

from ragson_sdk.chunking.chunkers.semantic import SemanticChunker
from ragson_sdk.chunking.schemas import ChunkingRequest, SemanticChunking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_testkit.wiremock import Lane


async def texts_of(lane: Lane, body: str) -> list[str]:
    chunker = SemanticChunker(
        config=SemanticChunking(
            breakpoint_percentile=50, sentence_buffer_size=0, max_chunk_characters=100
        ),
        embedding_model=LiteLLMEmbeddingModel(
            call_arguments=LiteLLMCallArguments(
                model="openai/topic-embedding",
                keyword_arguments={"api_key": "sk-test", "api_base": lane.base_url()},
                secret_values=("sk-test",),
            ),
            display_model_name="topic-embedding",
            batch_size=16,
            call_attempts=CallAttempts.fixed(1),
        ),
    )
    concept = ConceptDoc(
        path="policy.md", concept_type="document", title="Policy", body=body, content_hash="1"
    )
    result = await chunker.chunk(ChunkingRequest(knowledge_base_id="shop", concept=concept))
    return [chunk.text for chunk in result.chunks]


async def test_a_new_topic_starts_a_new_chunk(lane: Lane):
    texts = await texts_of(
        lane, "A refund takes five days. A refund is free. The shipping cost is flat."
    )

    assert texts == ["A refund takes five days. A refund is free.", "The shipping cost is flat."]


async def test_a_sentence_over_the_limit_is_cut(lane: Lane):
    texts = await texts_of(lane, f"A refund is free. {'refund ' * 40}ends.")

    assert max(map(len, texts)) <= 100
    assert " ".join(texts).split() == ["A", "refund", "is", "free.", *["refund"] * 40, "ends."]


async def test_a_document_of_one_long_sentence_is_cut(lane: Lane):
    texts = await texts_of(lane, "refund " * 40)

    assert max(map(len, texts)) <= 100
    assert " ".join(texts).split() == ["refund"] * 40
