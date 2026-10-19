from types import SimpleNamespace

import pytest

from rag_sdk.core.errors import ModelUnavailableError
from rag_sdk.embeddings.errors import EmbeddingModelLoadError, EmbeddingRequestError
from rag_sdk.embeddings.schemas import EmbeddingRequest
from rag_sdk.integrations.sentence_transformers.embedding_model import (
    SentenceTransformersEmbeddingModel,
)

SENTENCE_TRANSFORMER_CLASS = (
    "rag_sdk.integrations.sentence_transformers.embedding_model.SentenceTransformer"
)


def fake_encode_returning(vectors: list[list[float]]) -> list[SimpleNamespace]:
    return [SimpleNamespace(tolist=lambda vector=vector: vector) for vector in vectors]


def documents(*texts: str) -> EmbeddingRequest:
    return EmbeddingRequest(texts=texts, input_type="document")


def test_load_and_encode_failures_wrap_in_sdk_errors(mocker):
    sentence_transformer_cls = mocker.patch(SENTENCE_TRANSFORMER_CLASS)
    sentence_transformer_cls.side_effect = OSError("weights not downloaded")

    with pytest.raises(ModelUnavailableError):
        SentenceTransformersEmbeddingModel(model_name="BAAI/bge-m3", batch_size=8).embed(
            documents("texto")
        )

    sentence_transformer_cls.side_effect = RuntimeError("corrupt weights")
    with pytest.raises(EmbeddingModelLoadError, match="failed to load embedding model"):
        SentenceTransformersEmbeddingModel(model_name="BAAI/bge-m3", batch_size=8).embed(
            documents("texto")
        )

    sentence_transformer_cls.side_effect = None
    sentence_transformer_cls.return_value.encode.side_effect = RuntimeError("cuda oom")
    with pytest.raises(EmbeddingRequestError, match="failed to encode"):
        SentenceTransformersEmbeddingModel(model_name="BAAI/bge-m3", batch_size=8).embed(
            documents("texto")
        )


def test_model_loads_lazily_and_documents_are_encoded_in_batches(mocker):
    sentence_transformer_cls = mocker.patch(SENTENCE_TRANSFORMER_CLASS)
    encode = sentence_transformer_cls.return_value.encode
    encode.side_effect = lambda texts, **_: fake_encode_returning([[0.1, 0.2] for _ in texts])
    embedding_model = SentenceTransformersEmbeddingModel(model_name="BAAI/bge-m3", batch_size=2)

    assert sentence_transformer_cls.call_count == 0
    result = embedding_model.embed(documents("uno", "dos", "tres", "cuatro", "cinco"))

    assert sentence_transformer_cls.call_count == 1
    assert len(result.vectors) == 5
    assert result.dimensions == 2
    assert [call_args.args[0] for call_args in encode.call_args_list] == [
        ["uno", "dos"],
        ["tres", "cuatro"],
        ["cinco"],
    ]


def test_queries_get_prompt_name_while_documents_do_not(mocker):
    sentence_transformer_cls = mocker.patch(SENTENCE_TRANSFORMER_CLASS)
    encode = sentence_transformer_cls.return_value.encode
    encode.side_effect = lambda texts, **_: fake_encode_returning([[0.1, 0.2] for _ in texts])
    embedding_model = SentenceTransformersEmbeddingModel(
        model_name="Qwen/Qwen3-Embedding-0.6B", batch_size=8, query_prompt_name="query"
    )

    embedding_model.embed(EmbeddingRequest(texts=("consulta",), input_type="query"))
    embedding_model.embed(documents("documento"))

    assert encode.call_args_list[0].kwargs["prompt_name"] == "query"
    assert encode.call_args_list[1].kwargs["prompt_name"] is None
    assert encode.call_args_list[0].kwargs["normalize_embeddings"] is True
    assert encode.call_args_list[0].kwargs["convert_to_numpy"] is False
