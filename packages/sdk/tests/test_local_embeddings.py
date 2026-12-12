import threading
import time
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from typing import TypeVar

import pytest

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.embeddings.errors import EmbeddingModelLoadError, EmbeddingRequestError
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.integrations.sentence_transformers.cross_encoder_reranker import (
    CrossEncoderReranker,
)
from ragson_sdk.integrations.sentence_transformers.embedding_model import (
    SentenceTransformersEmbeddingModel,
)
from ragson_sdk.reranking.schemas import RerankRequest

SENTENCE_TRANSFORMER_CLASS = (
    "ragson_sdk.integrations.sentence_transformers.embedding_model.SentenceTransformer"
)
CROSS_ENCODER_CLASS = (
    "ragson_sdk.integrations.sentence_transformers.cross_encoder_reranker.CrossEncoder"
)
SECONDS_ON_DEVICE = 0.02
CALLS_PER_COMPONENT = 4

ResultT = TypeVar("ResultT")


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


class DeviceOccupancy:
    def __init__(self) -> None:
        self._counter_lock = threading.Lock()
        self._active_calls = 0
        self.most_concurrent_calls = 0

    def occupy(self, result: ResultT) -> ResultT:
        with self._counter_lock:
            self._active_calls += 1
            self.most_concurrent_calls = max(self.most_concurrent_calls, self._active_calls)
        time.sleep(SECONDS_ON_DEVICE)
        with self._counter_lock:
            self._active_calls -= 1
        return result


def test_local_models_never_run_on_the_device_at_the_same_time(mocker):
    occupancy = DeviceOccupancy()
    mocker.patch(SENTENCE_TRANSFORMER_CLASS).return_value.encode.side_effect = lambda texts, **_: (
        occupancy.occupy(fake_encode_returning([[0.1, 0.2] for _ in texts]))
    )
    mocker.patch(CROSS_ENCODER_CLASS).return_value.predict.side_effect = lambda pairs: (
        occupancy.occupy([0.5 for _ in pairs])
    )
    query_embedding_model = SentenceTransformersEmbeddingModel(
        model_name="sentence-transformers/all-MiniLM-L6-v2", batch_size=8
    )
    scorer_embedding_model = SentenceTransformersEmbeddingModel(
        model_name="sentence-transformers/all-MiniLM-L6-v2", batch_size=8
    )
    reranker = CrossEncoderReranker(model_name="cross-encoder/ms-marco-MiniLM-L-6-v2")
    chunk = RetrievedChunk(
        chunk_id="a",
        knowledge_base_id="demo_kb",
        concept_path="concepts/a.md",
        ordinal=0,
        text="text for a",
        content_hash="a",
        score=0.5,
    )
    calls = [
        lambda: query_embedding_model.embed(documents("pregunta")),
        lambda: scorer_embedding_model.embed(documents("contexto")),
        lambda: reranker.rerank(RerankRequest(query="pregunta", chunks=(chunk,), top_k=1)),
    ] * CALLS_PER_COMPONENT

    with ThreadPoolExecutor(max_workers=len(calls)) as executor:
        for future in [executor.submit(call) for call in calls]:
            future.result()

    assert occupancy.most_concurrent_calls == 1
