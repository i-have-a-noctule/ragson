from datetime import date
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from pydantic import SecretStr

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.litellm.model_catalog import ModelCatalogEntry
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.providers.benchmark_matching import openrouter_model_ids
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.application.providers.errors import LiveModelListingError
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.model_listing import (
    list_connection_models,
    list_models,
)
from ragson_server.application.providers.schemas import (
    OpenRouterCatalog,
    ProviderModelOption,
    VercelAIGatewayCatalog,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.credentials import (
    discover_provider_environment_connections,
)
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    ModelCatalogUnavailableError,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionSource,
    VercelAIGatewayCatalogEntry,
)
from ragson_server.infrastructure.connections.vercel_ai_gateway_models import (
    fetch_vercel_ai_gateway_model_catalog,
)

API_KEY = "vck-test-secret-key"
GATEWAY_RERANKER_TARGET = (
    "ragson_server.application.providers.adapters.vercel_ai_gateway.VercelAIGatewayReranker"
)
LITELLM_COST_DETAILS_TARGET = "ragson_server.application.providers.model_options.model_cost_details"
ENVIRONMENT_CONNECTION_ID = "env:vercel_ai_gateway"
SONNET = VercelAIGatewayCatalogEntry(
    model_id="anthropic/claude-sonnet-5",
    model_type="language",
    context_window_tokens=1_000_000,
    input_cost_per_million_tokens=3.0,
    output_cost_per_million_tokens=15.0,
    supports_tool_calling=True,
)
FREE_MODEL = VercelAIGatewayCatalogEntry(
    model_id="alibaba/qwen-free",
    model_type="language",
    context_window_tokens=None,
    input_cost_per_million_tokens=0.0,
    output_cost_per_million_tokens=0.0,
    supports_tool_calling=None,
)
RERANK_MODEL = VercelAIGatewayCatalogEntry(
    model_id="cohere/rerank-v3.5",
    model_type="reranking",
    context_window_tokens=None,
    input_cost_per_million_tokens=None,
    output_cost_per_million_tokens=None,
    supports_tool_calling=False,
)
EMBEDDING_MODEL = VercelAIGatewayCatalogEntry(
    model_id="openai/text-embedding-3-small",
    model_type="embedding",
    context_window_tokens=8192,
    input_cost_per_million_tokens=0.02,
    output_cost_per_million_tokens=None,
    supports_tool_calling=None,
)
GATEWAY_CATALOG = VercelAIGatewayCatalog(
    models={model.model_id: model for model in (SONNET, FREE_MODEL, RERANK_MODEL, EMBEDDING_MODEL)},
    retrieved_on=date(2026, 10, 23),
)


def gateway_credentials(*, settings: dict[str, str] | None = None) -> ProviderCredentials:
    return ProviderCredentials(
        connection=ProviderConnection(
            connection_id=ENVIRONMENT_CONNECTION_ID,
            display_name="Vercel AI Gateway",
            source=ConnectionSource.ENVIRONMENT,
            provider_type=ProviderType.VERCEL_AI_GATEWAY,
            enabled_capabilities=frozenset(
                {ProviderCapability.LLM, ProviderCapability.EMBEDDING, ProviderCapability.RERANK}
            ),
            settings=settings or {},
        ),
        secret_values={"api_key": SecretStr(API_KEY)},
    )


async def gateway_options(
    capability: ProviderCapability,
    catalog: VercelAIGatewayCatalog,
    *,
    live: bool = False,
    http_client: httpx.AsyncClient | None = None,
) -> list[ProviderModelOption]:
    return await list_models(
        gateway_credentials(),
        capability,
        live=live,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog=catalog,
        http_client=http_client or MagicMock(),
    )


async def listed_models(
    capability: ProviderCapability, catalog: VercelAIGatewayCatalog
) -> list[str]:
    return [option.model for option in await gateway_options(capability, catalog)]


def gateway_factory(http_client: httpx.AsyncClient | None = None) -> ProviderFactory:
    return ProviderFactory(
        connections=MagicMock(),
        local_models=MagicMock(),
        tracing=NoopTracingRuntime(),
        settings=Settings(),
        call_attempts=CallAttempts.fixed(1),
        http_client=http_client or MagicMock(),
    )


class GatewayServer:
    """Answers every request with one response and keeps the requests."""

    def __init__(self, response: httpx.Response) -> None:
        self._response = response
        self.requests: list[httpx.Request] = []
        self.client = httpx.AsyncClient(transport=httpx.MockTransport(self._respond))

    def _respond(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self._response


def gateway_with_models(*model_payloads: dict) -> GatewayServer:
    return GatewayServer(httpx.Response(200, json={"data": list(model_payloads)}))


@pytest.mark.parametrize(
    ("environment", "expected_key"),
    [
        (
            {
                "AI_GATEWAY_API_KEY": "vercel-name",
                "VERCEL_AI_GATEWAY_API_KEY": "litellm-name",
                "VERCEL_OIDC_TOKEN": "oidc",
            },
            "vercel-name",
        ),
        (
            {"VERCEL_AI_GATEWAY_API_KEY": "litellm-name", "VERCEL_OIDC_TOKEN": "oidc"},
            "litellm-name",
        ),
        ({"VERCEL_OIDC_TOKEN": "oidc"}, "oidc"),
    ],
)
def test_the_environment_connection_takes_the_first_key_variable_present(environment, expected_key):
    (connection,) = discover_provider_environment_connections(environment)

    assert connection.connection_id == ENVIRONMENT_CONNECTION_ID
    assert connection.secret_values["api_key"].get_secret_value() == expected_key


def test_chat_and_embedding_route_through_litellm_with_the_gateway_prefix():
    credentials = gateway_credentials()

    chat_arguments = build_litellm_arguments(
        credentials, ProviderCapability.LLM, SONNET.model_id, timeout_seconds=5.0
    )
    embedding_arguments = build_litellm_arguments(
        credentials, ProviderCapability.EMBEDDING, EMBEDDING_MODEL.model_id, timeout_seconds=5.0
    )

    assert chat_arguments.model == f"vercel_ai_gateway/{SONNET.model_id}"
    assert embedding_arguments.model == f"vercel_ai_gateway/{EMBEDDING_MODEL.model_id}"
    assert chat_arguments.keyword_arguments["api_key"] == API_KEY


@pytest.mark.parametrize(
    ("settings", "expected_api_base"),
    [
        ({}, "https://ai-gateway.vercel.sh/v1"),
        ({"api_base": "https://gateway.example.test/v1"}, "https://gateway.example.test/v1"),
    ],
)
def test_rerank_uses_the_gateway_reranker_with_the_connection_api_base(
    mocker, settings, expected_api_base
):
    gateway_reranker_class = mocker.patch(GATEWAY_RERANKER_TARGET)

    reranker = gateway_factory().build_reranker(
        gateway_credentials(settings=settings), RERANK_MODEL.model_id, tracing=None
    )

    assert reranker is gateway_reranker_class.return_value
    assert gateway_reranker_class.call_args.kwargs["model"] == RERANK_MODEL.model_id
    assert gateway_reranker_class.call_args.kwargs["api_base"] == expected_api_base


def test_a_gateway_reranker_built_without_an_api_key_is_refused():
    keyless_credentials = gateway_credentials().model_copy(update={"secret_values": {}})

    with pytest.raises(InvalidConnectionConfigurationError):
        gateway_factory().build_reranker(keyless_credentials, RERANK_MODEL.model_id, tracing=None)


async def test_the_catalog_reads_type_context_price_and_tool_use():
    server = gateway_with_models(
        {
            "id": "alibaba/qwen-3-14b",
            "type": "language",
            "context_window": 40960,
            "tags": ["reasoning", "tool-use"],
            "pricing": {"input": "0.00000012", "output": "0.00000024", "web_search": "10"},
        },
        {"id": "cohere/rerank-v3.5", "type": "reranking", "pricing": {}},
    )

    qwen, rerank = await fetch_vercel_ai_gateway_model_catalog(server.client, timeout_seconds=5.0)

    assert qwen.model_type == "language"
    assert qwen.context_window_tokens == 40960
    assert qwen.input_cost_per_million_tokens == pytest.approx(0.12)
    assert qwen.output_cost_per_million_tokens == pytest.approx(0.24)
    assert qwen.supports_tool_calling is True
    assert rerank.input_cost_per_million_tokens is None
    assert rerank.supports_tool_calling is None


async def test_an_unreadable_catalog_is_unavailable():
    server = gateway_with_models({"type": "language"})

    with pytest.raises(ModelCatalogUnavailableError):
        await fetch_vercel_ai_gateway_model_catalog(server.client, timeout_seconds=5.0)


async def test_each_capability_lists_only_its_catalog_models():
    assert await listed_models(ProviderCapability.LLM, GATEWAY_CATALOG) == [
        FREE_MODEL.model_id,
        SONNET.model_id,
    ]
    assert await listed_models(ProviderCapability.EMBEDDING, GATEWAY_CATALOG) == [
        EMBEDDING_MODEL.model_id
    ]
    assert await listed_models(ProviderCapability.RERANK, GATEWAY_CATALOG) == [
        RERANK_MODEL.model_id
    ]


async def test_catalog_options_keep_free_prices_and_tool_use_only_for_language_models():
    free_option, sonnet_option = await gateway_options(ProviderCapability.LLM, GATEWAY_CATALOG)
    (rerank_option,) = await gateway_options(ProviderCapability.RERANK, GATEWAY_CATALOG)

    assert free_option.input_cost_per_million_tokens == 0.0
    assert sonnet_option.context_window_tokens == SONNET.context_window_tokens
    assert sonnet_option.supports_tool_calling is True
    assert rerank_option.supports_tool_calling is None


async def test_an_empty_catalog_falls_back_to_the_litellm_cost_map():
    chat_models = await listed_models(ProviderCapability.LLM, VercelAIGatewayCatalog())

    assert chat_models
    assert all(not model.startswith("vercel_ai_gateway/") for model in chat_models)
    assert await listed_models(ProviderCapability.RERANK, VercelAIGatewayCatalog()) == []


async def test_live_listing_authenticates_and_filters_by_model_type():
    server = gateway_with_models(
        {"id": RERANK_MODEL.model_id, "type": "reranking"},
        {"id": SONNET.model_id, "type": "language"},
    )

    model_ids = await gateway_factory(server.client).fetch_live_model_ids(
        gateway_credentials(), ProviderCapability.RERANK
    )

    assert model_ids == [RERANK_MODEL.model_id]
    (request,) = server.requests
    assert request.url.copy_with(query=None) == "https://ai-gateway.vercel.sh/v1/models"
    assert dict(request.url.params) == {"include_availability": "true"}
    assert request.headers["Authorization"] == f"Bearer {API_KEY}"


async def test_a_rejected_live_listing_is_a_redacted_listing_error():
    server = GatewayServer(httpx.Response(401, text=f"bad key {API_KEY}"))

    with pytest.raises(LiveModelListingError) as raised:
        await gateway_factory(server.client).fetch_live_model_ids(
            gateway_credentials(), ProviderCapability.LLM
        )

    assert API_KEY not in str(raised.value)


@pytest.mark.parametrize(
    ("gateway_model", "expected_openrouter_ids"),
    [
        ("anthropic/claude-sonnet-5", ("anthropic/claude-sonnet-5",)),
        ("spacexai/grok-4.5", ("spacexai/grok-4.5", "x-ai/grok-4.5")),
        ("zai/glm-4.6", ("zai/glm-4.6", "z-ai/glm-4.6")),
    ],
)
def test_gateway_ids_match_openrouter_ids_through_creator_aliases(
    gateway_model, expected_openrouter_ids
):
    spec = provider_type_spec(ProviderType.VERCEL_AI_GATEWAY)

    assert openrouter_model_ids(spec, gateway_model) == expected_openrouter_ids


def test_a_gateway_id_without_a_creator_is_matched_as_is():
    spec = provider_type_spec(ProviderType.VERCEL_AI_GATEWAY)

    assert openrouter_model_ids(spec, "standalone-model") == ("standalone-model",)


async def test_live_options_take_the_gateway_catalog_price_over_litellm(mocker):
    server = gateway_with_models({"id": SONNET.model_id, "type": "language"})
    mocker.patch(
        LITELLM_COST_DETAILS_TARGET,
        return_value=ModelCatalogEntry(
            model_id=SONNET.model_id, input_cost_per_token=0.000099, max_input_tokens=200_000
        ),
    )

    (live_option,) = [
        option
        for option in await gateway_options(
            ProviderCapability.LLM, GATEWAY_CATALOG, live=True, http_client=server.client
        )
        if option.source == "live"
    ]

    assert live_option.input_cost_per_million_tokens == SONNET.input_cost_per_million_tokens
    assert live_option.context_window_tokens == SONNET.context_window_tokens


async def test_other_providers_never_touch_the_gateway_catalog():
    connections = AsyncMock()
    connections.get_connection.return_value = ProviderConnection(
        connection_id="env:openai",
        display_name="OpenAI",
        source=ConnectionSource.ENVIRONMENT,
        provider_type=ProviderType.OPENAI,
        enabled_capabilities=frozenset({ProviderCapability.LLM}),
    )
    gateway_catalog_cache = MagicMock()

    await list_connection_models(
        "env:openai",
        ProviderCapability.LLM,
        live=False,
        connections=connections,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog_cache=gateway_catalog_cache,
        http_client=MagicMock(),
    )

    gateway_catalog_cache.catalog.assert_not_called()
