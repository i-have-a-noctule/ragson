from unittest.mock import MagicMock

from rag_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from rag_sdk.tracing.noop import NoopTracingRuntime
from rag_server.application.providers.factory import ProviderFactory
from rag_server.application.providers.service import LOCAL_CONNECTION_ID
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from rag_server.infrastructure.connections.schemas import ConnectionSource
from rag_server.infrastructure.local_models.local_model_manager import LocalModelManager

BGE_M3_MODEL_ID = "BAAI/bge-m3"
QWEN3_EMBEDDING_MODEL_ID = "Qwen/Qwen3-Embedding-0.6B"
EMBEDDING_BATCH_SIZE = 7


def make_factory(tmp_path) -> ProviderFactory:
    return ProviderFactory(
        connections=MagicMock(),
        local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
        tracing=NoopTracingRuntime(),
        settings=Settings(openrouter_api_key="test-key", embedding_batch_size=EMBEDDING_BATCH_SIZE),
    )


def credentials_for(provider_type: ProviderType, connection_id: str) -> ProviderCredentials:
    return ProviderCredentials(
        connection=ProviderConnection(
            connection_id=connection_id,
            display_name=provider_type.value,
            source=ConnectionSource.BUILTIN,
            provider_type=provider_type,
            enabled_capabilities=frozenset({ProviderCapability.EMBEDDING}),
        ),
        secret_values={"api_key": "test-key"},  # pyright: ignore[reportArgumentType]
    )


def test_local_embedding_models_wire_model_specific_options(tmp_path, mocker):
    sentence_transformers_cls = mocker.patch(
        "rag_server.application.providers.factory.SentenceTransformersEmbeddingModel"
    )
    factory = make_factory(tmp_path)
    local_credentials = credentials_for(ProviderType.LOCAL, LOCAL_CONNECTION_ID)

    factory.build_embedding_model(local_credentials, BGE_M3_MODEL_ID, tracing=None)
    factory.build_embedding_model(local_credentials, QWEN3_EMBEDDING_MODEL_ID, tracing=None)

    first_call, second_call = sentence_transformers_cls.call_args_list
    assert first_call.kwargs["model_name"] == BGE_M3_MODEL_ID
    assert first_call.kwargs["batch_size"] == EMBEDDING_BATCH_SIZE
    assert first_call.kwargs["query_prompt_name"] is None
    assert second_call.kwargs["model_name"] == QWEN3_EMBEDDING_MODEL_ID
    assert second_call.kwargs["query_prompt_name"] == "query"


def test_remote_embedding_models_report_the_selected_model_name(tmp_path):
    factory = make_factory(tmp_path)
    remote_credentials = credentials_for(ProviderType.OPENROUTER, "env:openrouter")

    embedding_model = factory.build_embedding_model(
        remote_credentials, "openai/text-embedding-3-small", tracing=None
    )

    assert isinstance(embedding_model, LiteLLMEmbeddingModel)
    assert embedding_model.model_name == "openai/text-embedding-3-small"
