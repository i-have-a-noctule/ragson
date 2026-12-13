"""Runs late chunking on a tiny BERT with random weights, so the real tokenizer, pooling and
offsets are exercised without a download."""

from pathlib import Path

import pytest
import torch
from sentence_transformers import SentenceTransformer
from sentence_transformers.models import Pooling, Transformer
from transformers import BertConfig, BertModel, BertTokenizerFast

from ragson_sdk.embeddings.errors import EmbeddingRequestError, LateChunkingUnsupportedError
from ragson_sdk.embeddings.schemas import (
    EmbeddingRequest,
    EmbeddingVector,
    PassagesEmbeddingRequest,
)
from ragson_sdk.integrations.sentence_transformers import late_chunking
from ragson_sdk.integrations.sentence_transformers.embedding_model import (
    SentenceTransformersEmbeddingModel,
)
from ragson_sdk.testing.embeddings import FakeEmbeddingModel

SPECIAL_TOKENS = ("[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]")
WORDS = ("refund", "policy", "limit", "days", "thirty", "travel", "hotel", "passage", ":", ".")
MAXIMUM_TOKENS = 16
HIDDEN_SIZE = 32


@pytest.fixture(scope="module")
def model_directory(tmp_path_factory) -> Path:
    torch.manual_seed(7)
    directory = tmp_path_factory.mktemp("tiny-bert")
    vocabulary = {token: index for index, token in enumerate((*SPECIAL_TOKENS, *WORDS))}
    transformer_directory = directory / "transformer"
    BertTokenizerFast(vocab=vocabulary).save_pretrained(transformer_directory)
    BertModel(
        BertConfig(
            vocab_size=len(vocabulary),
            hidden_size=HIDDEN_SIZE,
            num_hidden_layers=1,
            num_attention_heads=2,
            intermediate_size=HIDDEN_SIZE,
            max_position_embeddings=MAXIMUM_TOKENS,
        )
    ).save_pretrained(transformer_directory)
    transformer = Transformer(str(transformer_directory), max_seq_length=MAXIMUM_TOKENS)
    model = SentenceTransformer(
        modules=[transformer, Pooling(HIDDEN_SIZE, pooling_mode="mean")], device="cpu"
    )
    model.save(str(directory / "model"))
    return directory / "model"


def embedding_model(
    directory: Path, *, document_prefix: str | None = None, supports_late_chunking: bool = True
) -> SentenceTransformersEmbeddingModel:
    return SentenceTransformersEmbeddingModel(
        model_name=str(directory),
        batch_size=8,
        document_prefix=document_prefix,
        supports_late_chunking=supports_late_chunking,
    )


async def passage_vectors(
    model: SentenceTransformersEmbeddingModel, *passages: str
) -> tuple[EmbeddingVector, ...]:
    return (await model.embed_passages(PassagesEmbeddingRequest(passages=passages))).vectors


async def plain_vectors(
    model: SentenceTransformersEmbeddingModel, *texts: str
) -> tuple[EmbeddingVector, ...]:
    return (await model.embed(EmbeddingRequest(texts=texts, input_type="document"))).vectors


@pytest.mark.parametrize("document_prefix", [None, "passage: "])
async def test_a_document_with_one_passage_embeds_as_before(model_directory, document_prefix):
    model = embedding_model(model_directory, document_prefix=document_prefix)

    (late,) = await passage_vectors(model, "refund policy")
    (plain,) = await plain_vectors(model, "refund policy")

    assert late == pytest.approx(plain, abs=0.001)


async def test_the_vector_of_a_passage_depends_on_its_document(model_directory):
    model = embedding_model(model_directory)

    in_refunds = await passage_vectors(model, "refund policy", "limit thirty days")
    in_travel = await passage_vectors(model, "travel hotel", "limit thirty days")
    alone = await plain_vectors(model, "limit thirty days")

    assert len(in_refunds) == 2
    assert {len(vector) for vector in in_refunds} == {HIDDEN_SIZE}
    assert sum(component**2 for component in in_refunds[1]) == pytest.approx(1.0)
    assert in_refunds[1] != pytest.approx(in_travel[1], abs=0.001)
    assert in_refunds[1] != pytest.approx(alone[0], abs=0.001)


async def test_each_passage_is_the_mean_of_its_own_tokens(model_directory):
    model = embedding_model(model_directory, document_prefix="passage: ")
    encoder = SentenceTransformer(str(model_directory), device="cpu")
    tokens = encoder.encode(
        "passage: refund policy\n\nlimit", output_value="token_embeddings", convert_to_numpy=False
    )
    # [CLS] passage : refund policy limit [SEP]
    assert isinstance(tokens, torch.Tensor)
    expected = torch.nn.functional.normalize(tokens[3:5].mean(dim=0), dim=0).tolist()

    first, _ = await passage_vectors(model, "refund policy", "limit")

    assert first == pytest.approx(expected, abs=0.001)


async def test_a_long_document_is_read_in_windows_and_no_passage_is_lost(model_directory):
    model = embedding_model(model_directory)
    oversized = " ".join(["refund"] * (MAXIMUM_TOKENS * 2))
    passages = ("limit thirty days", "travel hotel", oversized, "policy", "days")

    vectors = await passage_vectors(model, *passages)

    assert len(vectors) == len(passages)
    assert vectors[2] == pytest.approx((await plain_vectors(model, oversized))[0], abs=0.001)


async def test_a_shift_between_tokens_and_vectors_is_an_error(model_directory, monkeypatch):
    model = embedding_model(model_directory)
    monkeypatch.setattr(late_chunking, "_token_spans", lambda _model, _text: [])

    with pytest.raises(EmbeddingRequestError, match="0 tokens for"):
        await passage_vectors(model, "refund", "policy")


async def test_a_model_without_mean_pooling_refuses(model_directory):
    request = PassagesEmbeddingRequest(passages=("refund",))

    for model in (
        FakeEmbeddingModel(),
        embedding_model(model_directory, supports_late_chunking=False),
    ):
        assert not model.supports_late_chunking
        with pytest.raises(LateChunkingUnsupportedError, match="mean pooling"):
            await model.embed_passages(request)
