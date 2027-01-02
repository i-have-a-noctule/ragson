from collections.abc import Iterable
from datetime import date

from ragson_sdk.integrations.litellm import model_catalog
from ragson_sdk.strategies.schemas import ProviderProvenance
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import (
    LiveListingAccess,
    ModelListingRequest,
    ProviderCatalogs,
    SubscriptionCatalogs,
)
from ragson_server.application.providers.model_options import bare_model_id, model_cost_ids
from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.providers.schemas import (
    OpenRouterCatalog,
    ProviderModelOption,
    VercelAIGatewayCatalog,
)
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.application.providers.subscription_catalog import (
    EMPTY_SUBSCRIPTION_CATALOG,
    SubscriptionCatalog,
)
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    EMPTY_VERCEL_AI_GATEWAY_CATALOG,
    VercelAIGatewayCatalogCache,
)
from ragson_server.infrastructure.catalogs.model_benchmark_catalog import model_benchmark
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ModelBenchmark,
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCredentials,
    OpenRouterModelInfo,
)
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager

ARTIFICIAL_ANALYSIS_LABEL = "Artificial Analysis Intelligence Index"
ARTIFICIAL_ANALYSIS_SOURCE_LABEL = "Artificial Analysis via OpenRouter"
ARTIFICIAL_ANALYSIS_URL = "https://artificialanalysis.ai/leaderboards/models"


def tool_calling_support(provider_type: ProviderType, model: str) -> bool | None:
    spec = provider_type_spec(provider_type)
    return model_catalog.tool_calling_support(model_cost_ids(spec, ProviderCapability.LLM, model))


def cannot_call_tools(providers_used: Iterable[ProviderProvenance]) -> bool:
    """True only when the catalog says that the answer model has no tools; unknown gets a try."""
    return any(
        tool_calling_support(ProviderType(provenance.provider_type), provenance.model) is False
        for provenance in providers_used
        if provenance.role == ProviderRole.LLM
    )


def vision_support(provider_type: ProviderType, model: str) -> bool | None:
    spec = provider_type_spec(provider_type)
    return model_catalog.vision_support(model_cost_ids(spec, ProviderCapability.LLM, model))


def _openrouter_model(
    adapter: ProviderAdapter, spec: ProviderTypeSpec, model: str, catalog: OpenRouterCatalog
) -> OpenRouterModelInfo | None:
    for openrouter_model_id in adapter.openrouter_model_ids(spec, model):
        openrouter_model = catalog.models.get(openrouter_model_id)
        if openrouter_model is not None:
            return openrouter_model
    return None


def _language_model_benchmark(
    option: ProviderModelOption,
    openrouter_model: OpenRouterModelInfo | None,
    retrieved_on: date | None,
) -> ModelBenchmark | None:
    is_language_model = option.capability is ProviderCapability.LLM
    if not is_language_model or openrouter_model is None or retrieved_on is None:
        return None
    intelligence_index = openrouter_model.intelligence_index
    if intelligence_index is None:
        return None
    return ModelBenchmark(
        name="artificial_analysis_intelligence",
        label=ARTIFICIAL_ANALYSIS_LABEL,
        value=intelligence_index,
        source_label=ARTIFICIAL_ANALYSIS_SOURCE_LABEL,
        source_url=ARTIFICIAL_ANALYSIS_URL,
        retrieved_on=retrieved_on,
    )


def _bundled_benchmark(adapter: ProviderAdapter, model: str) -> ModelBenchmark | None:
    benchmark = model_benchmark(model)
    if benchmark is not None or not adapter.names_models_by_creator:
        return benchmark
    return model_benchmark(bare_model_id(model, (model.split("/", 1)[0],)))


def _with_metadata(
    option: ProviderModelOption, adapter: ProviderAdapter, request: ModelListingRequest
) -> ProviderModelOption:
    openrouter_catalog = request.catalogs.openrouter
    openrouter_model = _openrouter_model(adapter, request.spec, option.model, openrouter_catalog)
    benchmark = _bundled_benchmark(adapter, option.model) or _language_model_benchmark(
        option, openrouter_model, openrouter_catalog.retrieved_on
    )
    detailed_option = adapter.with_provider_details(
        option, openrouter_model=openrouter_model, request=request
    )
    return detailed_option.model_copy(update={"benchmark": benchmark})


async def list_models(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    *,
    live: bool,
    local_models: LocalModelManager,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog: VercelAIGatewayCatalog,
    subscription_catalog: SubscriptionCatalog,
    access: LiveListingAccess,
) -> list[ProviderModelOption]:
    request = ModelListingRequest(
        credentials=credentials,
        capability=capability,
        live=live,
        local_models=local_models,
        catalogs=ProviderCatalogs(
            openrouter=openrouter_catalog,
            vercel_ai_gateway=vercel_ai_gateway_catalog,
            subscription=subscription_catalog,
        ),
        access=access,
    )
    adapter = provider_adapter_for(credentials.connection.provider_type)
    listed_options = await adapter.listed_options(request)
    return [_with_metadata(option, adapter, request) for option in listed_options]


async def _subscription_catalog(
    provider_type: ProviderType, catalogs: SubscriptionCatalogs, *, live: bool
) -> SubscriptionCatalog:
    cache = catalogs.get(provider_type)
    if cache is None:
        return EMPTY_SUBSCRIPTION_CATALOG
    return await (cache.refresh_now() if live else cache.loaded())


async def list_connection_models(
    connection_id: str,
    capability: ProviderCapability,
    *,
    live: bool,
    connections: ProviderConnectionService,
    local_models: LocalModelManager,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog_cache: VercelAIGatewayCatalogCache,
    subscription_catalogs: SubscriptionCatalogs,
    access: LiveListingAccess,
) -> list[ProviderModelOption]:
    credentials = (
        await connections.get_credentials(connection_id)
        if live
        else ConnectionCredentials(connection=await connections.get_connection(connection_id))
    )
    adapter = provider_adapter_for(credentials.connection.provider_type)
    vercel_ai_gateway_catalog = (
        vercel_ai_gateway_catalog_cache.catalog()
        if adapter.reads_vercel_ai_gateway_catalog
        else EMPTY_VERCEL_AI_GATEWAY_CATALOG
    )
    return await list_models(
        credentials,
        capability,
        live=live,
        local_models=local_models,
        openrouter_catalog=openrouter_catalog,
        vercel_ai_gateway_catalog=vercel_ai_gateway_catalog,
        subscription_catalog=await _subscription_catalog(
            credentials.connection.provider_type, subscription_catalogs, live=live
        ),
        access=access,
    )
