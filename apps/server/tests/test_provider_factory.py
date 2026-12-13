from unittest.mock import MagicMock

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.litellm.embedding_batch_client import LiteLLMEmbeddingBatchClient
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.openrouter.embedding_batch_client import OpenRouterEmbeddingBatchClient
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.application.providers.service import LOCAL_CONNECTION_ID
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.schemas import ConnectionSource
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager

BGE_M3_MODEL_ID = "BAAI/bge-m3"
QWEN3_EMBEDDING_MODEL_ID = "Qwen/Qwen3-Embedding-0.6B"
EMBEDDING_BATCH_SIZE = 7


def make_factory(tmp_path) -> ProviderFactory:
    return ProviderFactory(
        connections=MagicMock(),
        local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
        tracing=NoopTracingRuntime(),
        settings=Settings(embedding_batch_size=EMBEDDING_BATCH_SIZE),
        call_attempts=CallAttempts.fixed(1),
        http_client=MagicMock(),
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
        "ragson_sdk.integrations.sentence_transformers.embedding_model.SentenceTransformersEmbeddingModel"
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


@pytest.mark.parametrize(
    ("provider_type", "supports_batches"),
    [
        (ProviderType.OPENAI, True),
        (ProviderType.AZURE_OPENAI, True),
        (ProviderType.OPENROUTER, True),
        (ProviderType.GEMINI, False),
        (ProviderType.LOCAL, False),
    ],
)
def test_the_catalog_marks_the_providers_with_an_embedding_batch_api(
    provider_type, supports_batches
):
    assert provider_type_spec(provider_type).supports_embedding_batches is supports_batches


def test_openai_gets_a_litellm_batch_client_with_the_bare_model(tmp_path):
    factory = make_factory(tmp_path)

    client = factory.build_embedding_batch_client(
        credentials_for(ProviderType.OPENAI, "env:openai"), "text-embedding-3-small", tracing=None
    )

    assert isinstance(client, LiteLLMEmbeddingBatchClient)
    assert client.model_name == "text-embedding-3-small"


def test_openrouter_gets_its_own_batch_client_with_the_routed_model(tmp_path):
    factory = make_factory(tmp_path)

    client = factory.build_embedding_batch_client(
        credentials_for(ProviderType.OPENROUTER, "env:openrouter"),
        "openai/text-embedding-3-small",
        tracing=None,
    )

    assert isinstance(client, OpenRouterEmbeddingBatchClient)
    assert client.model_name == "openai/text-embedding-3-small"


@pytest.mark.parametrize("provider_type", [ProviderType.GEMINI, ProviderType.MISTRAL])
def test_providers_without_a_batch_api_get_no_batch_client(tmp_path, provider_type):
    factory = make_factory(tmp_path)

    client = factory.build_embedding_batch_client(
        credentials_for(provider_type, f"env:{provider_type.value}"),
        "an-embedding-model",
        tracing=None,
    )

    assert client is None


async def test_disabled_embedding_batches_give_no_client(tmp_path):
    factory = ProviderFactory(
        connections=MagicMock(),
        local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
        tracing=NoopTracingRuntime(),
        settings=Settings(embedding_batches_enabled=False),
        call_attempts=CallAttempts.fixed(1),
        http_client=MagicMock(),
    )
    key = ResolvedRoleKey(connection_id="env:openai", revision="1", model="text-embedding-3-small")

    assert await factory.embedding_batch_client(key) is None
