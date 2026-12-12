from unittest.mock import MagicMock

import httpx
import pytest

from ragson_server.application.providers.errors import LiveModelListingError
from ragson_server.application.providers.model_listing import fetch_live_model_ids, list_models
from ragson_server.application.providers.model_options import cost_map_catalog_options
from ragson_server.application.providers.schemas import OpenRouterCatalog, VercelAIGatewayCatalog
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.openrouter_models import (
    OPENROUTER_MODEL_CATALOG_URL,
)
from ragson_server.infrastructure.connections.schemas import ConnectionSource

EMBEDDING_MODEL = "openai/text-embedding-3-small"
OPENROUTER_API_KEY = "sk-or-test-key"
HTTPX_GET_TARGET = "ragson_server.infrastructure.connections.openrouter_models.httpx.get"


def openrouter_credentials() -> ProviderCredentials:
    return ProviderCredentials(
        connection=ProviderConnection(
            connection_id="env:openrouter",
            display_name="OpenRouter",
            source=ConnectionSource.ENVIRONMENT,
            provider_type=ProviderType.OPENROUTER,
            enabled_capabilities=frozenset({ProviderCapability.EMBEDDING}),
        ),
        secret_values={"api_key": OPENROUTER_API_KEY},  # pyright: ignore[reportArgumentType]
    )


def embedding_models_response(*model_ids: str) -> httpx.Response:
    return httpx.Response(
        200,
        json={"data": [{"id": model_id, "name": model_id} for model_id in model_ids]},
        request=httpx.Request("GET", OPENROUTER_MODEL_CATALOG_URL),
    )


def test_openrouter_embedding_catalog_suggests_the_configured_embedding_model():
    options = list_models(
        openrouter_credentials(),
        ProviderCapability.EMBEDDING,
        live=False,
        local_models=MagicMock(),
        settings=Settings(embedding_model=EMBEDDING_MODEL),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
    )

    assert [option.model for option in options] == [EMBEDDING_MODEL]
    assert options[0].source == "catalog"


def test_openrouter_embedding_listing_asks_for_embedding_models_only(mocker):
    http_get = mocker.patch(
        HTTPX_GET_TARGET,
        return_value=embedding_models_response("qwen/qwen3-embedding-8b", EMBEDDING_MODEL),
    )
    chat_listing = mocker.patch(
        "ragson_server.application.providers.adapters.base.get_litellm"
    ).return_value.get_valid_models

    model_ids = fetch_live_model_ids(openrouter_credentials(), ProviderCapability.EMBEDDING)

    assert model_ids == [EMBEDDING_MODEL, "qwen/qwen3-embedding-8b"]
    assert http_get.call_args.args == (OPENROUTER_MODEL_CATALOG_URL,)
    assert http_get.call_args.kwargs["params"] == {"output_modalities": "embeddings"}
    assert http_get.call_args.kwargs["headers"] == {"Authorization": f"Bearer {OPENROUTER_API_KEY}"}
    chat_listing.assert_not_called()


def test_openrouter_embedding_listing_failure_is_a_redacted_listing_error(mocker):
    mocker.patch(
        HTTPX_GET_TARGET,
        side_effect=httpx.ConnectError(f"rejected key {OPENROUTER_API_KEY}"),
    )

    with pytest.raises(LiveModelListingError) as raised:
        fetch_live_model_ids(openrouter_credentials(), ProviderCapability.EMBEDDING)

    assert OPENROUTER_API_KEY not in str(raised.value)


def test_zai_lists_its_models_with_catalog_prices():
    options = cost_map_catalog_options(provider_type_spec(ProviderType.ZAI), ProviderCapability.LLM)

    flash = next(option for option in options if option.model == "glm-5.3-flash")
    assert flash.input_cost_per_million_tokens == pytest.approx(0.15)
    assert flash.output_cost_per_million_tokens == pytest.approx(0.50)
