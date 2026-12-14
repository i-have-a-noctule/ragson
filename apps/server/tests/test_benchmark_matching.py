import asyncio
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx

from ragson_server.application.providers import connection_testing
from ragson_server.application.providers.benchmark_matching import openrouter_model_ids
from ragson_server.application.providers.model_listing import list_models
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.schemas import OpenRouterCatalog, VercelAIGatewayCatalog
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.errors import ModelCatalogUnavailableError
from ragson_server.infrastructure.connections.schemas import ConnectionSource, OpenRouterModelInfo

CATALOG_DAY = date(2026, 10, 23)
OPUS = OpenRouterModelInfo(
    model_id="anthropic/claude-opus-5.5",
    input_cost_per_million_tokens=4.0,
    output_cost_per_million_tokens=20.0,
    intelligence_index=57.6,
)


def credentials_for(provider_type: ProviderType) -> ProviderCredentials:
    return ProviderCredentials(
        connection=ProviderConnection(
            connection_id=f"env:{provider_type.value}",
            display_name=provider_type.value,
            source=ConnectionSource.ENVIRONMENT,
            provider_type=provider_type,
            enabled_capabilities=frozenset(ProviderCapability),
        ),
    )


def test_openrouter_ids_pass_through():
    spec = provider_type_spec(ProviderType.OPENROUTER)
    assert openrouter_model_ids(spec, "openai/gpt-5") == ("openai/gpt-5",)


def test_direct_provider_ids_get_the_creator_prefix():
    spec = provider_type_spec(ProviderType.OPENAI)
    assert openrouter_model_ids(spec, "gpt-5") == ("openai/gpt-5",)


def test_dashed_versions_also_try_the_dotted_openrouter_spelling():
    spec = provider_type_spec(ProviderType.ANTHROPIC)
    assert openrouter_model_ids(spec, "claude-opus-5-5") == (
        "anthropic/claude-opus-5-5",
        "anthropic/claude-opus-5.5",
    )


def test_providers_without_an_openrouter_creator_match_nothing():
    spec = provider_type_spec(ProviderType.BEDROCK)
    assert openrouter_model_ids(spec, "anthropic.claude-opus-5-5") == ()


async def settled_catalog(cache: OpenRouterCatalogCache) -> OpenRouterCatalog:
    """The catalog after the refresh that this read starts, when one is due."""
    cache.catalog()
    await asyncio.sleep(0.01)
    return cache.catalog()


async def test_the_catalog_cache_keeps_the_last_good_copy_and_retries_later():
    clock = [datetime(2026, 10, 23, 9, tzinfo=UTC)]
    fetch = AsyncMock(return_value=(OPUS,))
    cache = OpenRouterCatalogCache(
        http_client=MagicMock(),
        refresh_after=timedelta(hours=24),
        retry_after=timedelta(minutes=5),
        timeout_seconds=1.0,
        enabled=True,
        fetch=fetch,
        now=lambda: clock[0],
    )

    assert (await settled_catalog(cache)).models == {OPUS.model_id: OPUS}
    assert cache.catalog().retrieved_on == CATALOG_DAY
    assert fetch.call_count == 1

    clock[0] += timedelta(hours=25)
    fetch.side_effect = ModelCatalogUnavailableError(reason="offline")
    assert (await settled_catalog(cache)).models == {OPUS.model_id: OPUS}
    clock[0] += timedelta(minutes=1)
    await settled_catalog(cache)
    assert fetch.call_count == 2

    clock[0] += timedelta(minutes=5)
    await settled_catalog(cache)
    assert fetch.call_count == 3


def test_a_disabled_catalog_cache_never_fetches():
    fetch = MagicMock()
    cache = OpenRouterCatalogCache(
        http_client=MagicMock(),
        refresh_after=timedelta(hours=24),
        retry_after=timedelta(minutes=5),
        timeout_seconds=1.0,
        enabled=False,
        fetch=fetch,
    )

    assert cache.catalog().models == {}
    fetch.assert_not_called()


async def test_language_models_get_the_artificial_analysis_index_and_openrouter_price():
    options = await list_models(
        credentials_for(ProviderType.OPENROUTER),
        ProviderCapability.LLM,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(
            models={OPUS.model_id: OPUS}, retrieved_on=CATALOG_DAY
        ),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    opus = next(option for option in options if option.model == OPUS.model_id)
    assert opus.benchmark is not None
    assert opus.benchmark.name == "artificial_analysis_intelligence"
    assert opus.benchmark.value == OPUS.intelligence_index
    assert opus.benchmark.retrieved_on == CATALOG_DAY
    assert opus.input_cost_per_million_tokens is not None


async def test_embedding_models_get_their_bundled_mteb_score():
    options = await list_models(
        credentials_for(ProviderType.OPENAI),
        ProviderCapability.EMBEDDING,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    small = next(option for option in options if option.model == "text-embedding-3-small")
    assert small.benchmark is not None
    assert small.benchmark.name == "mteb_retrieval"


async def test_rerank_models_with_a_per_query_price_report_it_per_thousand_queries():
    options = await list_models(
        credentials_for(ProviderType.COHERE),
        ProviderCapability.RERANK,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    priced = [option for option in options if option.cost_per_thousand_queries is not None]
    assert priced
    assert all(option.cost_per_thousand_queries > 0 for option in priced)


async def test_a_refresh_in_flight_serves_the_current_catalog_without_waiting():
    may_answer = asyncio.Event()
    fetch_count = 0

    async def slow_fetch(
        _http_client: httpx.AsyncClient, *, timeout_seconds: float
    ) -> tuple[OpenRouterModelInfo, ...]:
        nonlocal fetch_count
        fetch_count += 1
        await may_answer.wait()
        return (OPUS,)

    cache = OpenRouterCatalogCache(
        http_client=MagicMock(),
        refresh_after=timedelta(hours=24),
        retry_after=timedelta(minutes=5),
        timeout_seconds=1.0,
        enabled=True,
        fetch=slow_fetch,
    )

    assert (await settled_catalog(cache)).models == {}
    assert cache.catalog().models == {}

    may_answer.set()
    assert (await settled_catalog(cache)).models == {OPUS.model_id: OPUS}
    assert fetch_count == 1


def read_only_view(connection_id, provider_type, capabilities, settings=None):
    return SimpleNamespace(
        connection_id=connection_id,
        provider_type=provider_type,
        enabled_capabilities=capabilities,
        editable=False,
        settings=settings or {},
    )


async def test_startup_probes_skip_connections_with_nothing_to_test(monkeypatch):
    connections = AsyncMock()
    connections.list_connections.return_value = (
        read_only_view("env:openrouter", ProviderType.OPENROUTER, [ProviderCapability.LLM]),
        read_only_view(
            "env:cohere", ProviderType.COHERE, [ProviderCapability.LLM, ProviderCapability.RERANK]
        ),
        read_only_view("env:deepseek", ProviderType.DEEPSEEK, [ProviderCapability.LLM]),
        read_only_view(
            "env:anthropic_compatible",
            ProviderType.ANTHROPIC_COMPATIBLE,
            [ProviderCapability.LLM],
            settings={"models": "glm-5.4"},
        ),
    )
    connections.default_models_for_connection.side_effect = lambda connection_id: (
        {ProviderCapability.LLM: "deepseek-chat"} if connection_id == "env:deepseek" else {}
    )
    probed = []
    monkeypatch.setattr(
        connection_testing,
        "run_and_store_connection_test",
        AsyncMock(side_effect=lambda connection_id, **_: probed.append(connection_id)),
    )

    tested = await connection_testing.probe_read_only_provider_connections(
        connections=connections, factory=MagicMock(), stop_requested=asyncio.Event()
    )

    assert probed == ["env:openrouter", "env:deepseek", "env:anthropic_compatible"]
    assert tested == len(probed)


async def test_startup_probes_stop_once_shutdown_is_requested(monkeypatch):
    connections = AsyncMock()
    connections.list_connections.return_value = (
        read_only_view("env:openrouter", ProviderType.OPENROUTER, [ProviderCapability.LLM]),
        read_only_view("env:openai", ProviderType.OPENAI, [ProviderCapability.LLM]),
    )
    stop_requested = asyncio.Event()
    probed = []

    async def probe_then_stop(connection_id, **_):
        probed.append(connection_id)
        stop_requested.set()

    monkeypatch.setattr(connection_testing, "run_and_store_connection_test", probe_then_stop)

    tested = await connection_testing.probe_read_only_provider_connections(
        connections=connections, factory=MagicMock(), stop_requested=stop_requested
    )

    assert probed == ["env:openrouter"]
    assert tested == 1


async def test_openrouter_rerank_lists_only_its_rerank_models_with_their_benchmark():
    rerank_model = OpenRouterModelInfo(
        model_id="voyageai/rerank-2.5",
        input_cost_per_million_tokens=0.0,
        output_cost_per_million_tokens=0.0,
        intelligence_index=None,
        output_modalities=("rerank",),
    )
    options = await list_models(
        credentials_for(ProviderType.OPENROUTER),
        ProviderCapability.RERANK,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(
            models={OPUS.model_id: OPUS, rerank_model.model_id: rerank_model},
            retrieved_on=CATALOG_DAY,
        ),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    assert [option.model for option in options] == ["voyageai/rerank-2.5"]
    assert options[0].benchmark is not None
    assert options[0].benchmark.name == "agentset_elo"
    assert options[0].input_cost_per_million_tokens is None


async def test_openrouter_decision_models_come_from_its_decisions_listing():
    jev = OpenRouterModelInfo(
        model_id="typesafe/jev-1.13",
        input_cost_per_million_tokens=0.042,
        output_cost_per_million_tokens=0.0,
        intelligence_index=None,
        output_modalities=("decisions",),
    )
    decider = jev.model_copy(update={"model_id": "perplexity/pplx-decider-v1.2"})
    options = await list_models(
        credentials_for(ProviderType.OPENROUTER),
        ProviderCapability.DECISION,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(
            models={OPUS.model_id: OPUS, jev.model_id: jev, decider.model_id: decider},
            retrieved_on=CATALOG_DAY,
        ),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    assert [option.model for option in options] == [
        "perplexity/pplx-decider-v1.2",
        "typesafe/jev-1.13",
    ]
    assert options[1].benchmark is not None
    assert options[1].benchmark.name == "jevbench"


async def test_typesafe_lists_its_jev_decision_models():
    options = await list_models(
        credentials_for(ProviderType.TYPESAFE),
        ProviderCapability.DECISION,
        live=False,
        local_models=MagicMock(),
        settings=Settings(),
        openrouter_catalog=OpenRouterCatalog(),
        vercel_ai_gateway_catalog=VercelAIGatewayCatalog(),
        http_client=MagicMock(),
    )

    models = [option.model for option in options]
    assert "jev-1.13.0" in models
    jev = next(option for option in options if option.model == "jev-1.13.0")
    assert jev.benchmark is not None
    assert jev.benchmark.name == "jevbench"
