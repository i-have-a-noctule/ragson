from unittest.mock import MagicMock

import pytest

from ragson_server.application.connections.schemas import ConnectionDraft
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.application.providers.model_listing import list_connection_models
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalog
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType
from ragson_server.infrastructure.connections.credentials import (
    configured_model_price,
    parse_model_prices,
)
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from tests.test_compatible_provider_connections import ZAI_API_BASE
from tests.test_provider_connections import CATALOG_REFRESH, make_provider_client

PRICES = " glm-5.3-flash: 0.15 / 0.50 \n\nglm-5.4:1.4/4.4"


def test_prices_per_million_tokens_become_prices_per_token():
    prices = parse_model_prices(PRICES)

    assert prices["glm-5.3-flash"].input_cost_per_token == pytest.approx(1.5e-7)
    assert prices["glm-5.3-flash"].output_cost_per_token == pytest.approx(5e-7)
    assert prices["glm-5.4"].output_cost_per_token == pytest.approx(4.4e-6)


def test_a_dash_or_a_missing_price_is_unknown():
    prices = parse_model_prices("glm-5.4: 1.4 / 4.4 / 0.2 / -\nqwen3:8b: - / 0.6")

    glm, qwen = prices["glm-5.4"], prices["qwen3:8b"]
    assert glm.cache_read_cost_per_token == pytest.approx(2e-7)
    assert glm.cache_write_cost_per_token is None
    assert qwen.input_cost_per_token is None
    assert qwen.output_cost_per_token == pytest.approx(6e-7)


def test_a_malformed_price_entry_names_its_position():
    with pytest.raises(InvalidConnectionConfigurationError, match="entry 2"):
        parse_model_prices("glm-5.4: 1.4 / 4.4\nglm: x")


def test_entries_on_one_line_are_split_by_commas():
    prices = parse_model_prices("a: 1/2, b: 3/4")

    assert set(prices) == {"a", "b"}
    assert prices["b"].input_cost_per_token == pytest.approx(3e-6)


def test_an_unreadable_environment_value_prices_nothing():
    assert configured_model_price({"model_prices": "glm=0.1/0.2"}, "glm") is None


def test_a_malformed_price_is_refused_when_the_connection_is_saved(tmp_path):
    client, _ = make_provider_client(tmp_path)
    with client:
        response = client.post(
            "/providers/connections",
            json={
                "provider_type": ProviderType.ANTHROPIC_COMPATIBLE.value,
                "display_name": "Z.ai",
                "enabled_capabilities": [ProviderCapability.LLM.value],
                "settings": {"api_base": ZAI_API_BASE, "model_prices": "glm: x"},
                "secrets": {"api_key": "test-key"},
            },
        )

    assert response.status_code == 422
    assert "entry 1" in response.text


async def test_saved_prices_are_listed_with_the_models_and_never_sent_to_the_provider(tmp_path):
    _, connections = make_provider_client(tmp_path)
    view = await connections.create_connection(
        ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=(ProviderCapability.LLM.value,),
            settings={
                "api_base": "http://localhost:8000/v1",
                "models": "glm-5.3-flash",
                "model_prices": PRICES,
            },
        )
    )
    credentials = await connections.get_credentials(view.connection_id)
    arguments = build_litellm_arguments(
        credentials, ProviderCapability.LLM, "glm-5.3-flash", timeout_seconds=1.0
    )
    options = await list_connection_models(
        view.connection_id,
        ProviderCapability.LLM,
        live=False,
        connections=connections,
        local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
        settings=connections._settings,  # pyright: ignore[reportPrivateUsage]
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog_cache=VercelAIGatewayCatalogCache(
            http_client=MagicMock(),
            refresh_after=CATALOG_REFRESH,
            retry_after=CATALOG_REFRESH,
            timeout_seconds=1.0,
            enabled=False,
        ),
        http_client=MagicMock(),
    )

    assert view.settings["model_prices"] == "glm-5.3-flash: 0.15 / 0.50\nglm-5.4:1.4/4.4"
    assert "model_prices" not in arguments.keyword_arguments
    assert options[0].input_cost_per_million_tokens == pytest.approx(0.15)
    assert options[0].output_cost_per_million_tokens == pytest.approx(0.50)
