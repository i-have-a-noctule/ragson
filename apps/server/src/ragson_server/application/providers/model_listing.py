from collections.abc import Mapping
from datetime import date

from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import (
    ModelListingRequest,
    ProviderCatalogs,
)
from ragson_server.application.providers.model_options import bare_model_id, model_cost_ids
from ragson_server.application.providers.schemas import (
    OpenRouterCatalog,
    ProviderModelOption,
    VercelAIGatewayCatalog,
)
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    EMPTY_VERCEL_AI_GATEWAY_CATALOG,
    VercelAIGatewayCatalogCache,
)
from ragson_server.config import Settings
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
    model_cost = get_litellm().model_cost
    for catalog_id in model_cost_ids(spec, ProviderCapability.LLM, model):
        model_details = model_cost.get(catalog_id)
        supports_function_calling = (
            model_details.get("supports_function_calling")
            if isinstance(model_details, Mapping)
            else None
        )
        if isinstance(supports_function_calling, bool):
            return supports_function_calling
    return None


def fetch_live_model_ids(
    credentials: ProviderCredentials, capability: ProviderCapability
) -> list[str]:
    adapter = provider_adapter_for(credentials.connection.provider_type)
    return adapter.fetch_live_model_ids(credentials, capability)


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


def list_models(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    *,
    live: bool,
    local_models: LocalModelManager,
    settings: Settings,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog: VercelAIGatewayCatalog,
) -> list[ProviderModelOption]:
    request = ModelListingRequest(
        credentials=credentials,
        capability=capability,
        live=live,
        local_models=local_models,
        settings=settings,
        catalogs=ProviderCatalogs(
            openrouter=openrouter_catalog, vercel_ai_gateway=vercel_ai_gateway_catalog
        ),
    )
    adapter = provider_adapter_for(credentials.connection.provider_type)
    return [_with_metadata(option, adapter, request) for option in adapter.listed_options(request)]


def list_connection_models(
    connection_id: str,
    capability: ProviderCapability,
    *,
    live: bool,
    connections: ProviderConnectionService,
    local_models: LocalModelManager,
    settings: Settings,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog_cache: VercelAIGatewayCatalogCache,
) -> list[ProviderModelOption]:
    credentials = (
        connections.get_credentials(connection_id)
        if live
        else ConnectionCredentials(connection=connections.get_connection(connection_id))
    )
    adapter = provider_adapter_for(credentials.connection.provider_type)
    vercel_ai_gateway_catalog = (
        vercel_ai_gateway_catalog_cache.catalog()
        if adapter.reads_vercel_ai_gateway_catalog
        else EMPTY_VERCEL_AI_GATEWAY_CATALOG
    )
    return list_models(
        credentials,
        capability,
        live=live,
        local_models=local_models,
        settings=settings,
        openrouter_catalog=openrouter_catalog,
        vercel_ai_gateway_catalog=vercel_ai_gateway_catalog,
    )
