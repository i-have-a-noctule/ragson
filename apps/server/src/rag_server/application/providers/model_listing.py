from collections.abc import Mapping
from datetime import date
from operator import attrgetter
from typing import TypeVar

from rag_sdk.core.redaction import redact_secrets
from rag_sdk.core.schemas import JsonObject
from rag_sdk.integrations.litellm.runtime import get_litellm
from rag_server.application.providers.benchmark_matching import openrouter_model_ids
from rag_server.application.providers.call_arguments import build_litellm_arguments
from rag_server.application.providers.errors import LiveModelListingError
from rag_server.application.providers.schemas import (
    OpenRouterCatalog,
    ProviderModelOption,
    VercelAIGatewayCatalog,
)
from rag_server.application.providers.service import ProviderConnectionService
from rag_server.application.providers.vercel_ai_gateway_catalog import (
    EMPTY_VERCEL_AI_GATEWAY_CATALOG,
    VercelAIGatewayCatalogCache,
)
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.model_benchmark_catalog import model_benchmark
from rag_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from rag_server.infrastructure.catalogs.schemas import (
    ModelBenchmark,
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
    ProviderTypeSpec,
)
from rag_server.infrastructure.connections.openrouter_models import (
    fetch_openrouter_model_ids,
)
from rag_server.infrastructure.connections.schemas import (
    ConnectionCredentials,
    OpenRouterModelInfo,
    VercelAIGatewayCatalogEntry,
)
from rag_server.infrastructure.connections.vercel_ai_gateway_models import (
    VERCEL_AI_GATEWAY_API_BASE,
    VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY,
    fetch_vercel_ai_gateway_model_ids,
)
from rag_server.infrastructure.local_models.local_model_manager import LocalModelManager
from rag_server.infrastructure.local_models.schemas import LocalModelState

TOKENS_PER_MILLION = 1_000_000
QUERIES_PER_THOUSAND = 1_000
ARTIFICIAL_ANALYSIS_LABEL = "Artificial Analysis Intelligence Index"
ARTIFICIAL_ANALYSIS_SOURCE_LABEL = "Artificial Analysis via OpenRouter"
ARTIFICIAL_ANALYSIS_URL = "https://artificialanalysis.ai/leaderboards/models"
EMPTY_LIVE_LISTING_ERROR = "the provider listed no models; check the credentials and base URL"
MODEL_COST_MODE_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "chat",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "evaluation",
}
# OpenRouter's /models filter names each kind of model by what it outputs.
OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.EMBEDDING: "embeddings",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "decisions",
}
API_KEY_ARGUMENT = "api_key"
API_BASE_ARGUMENT = "api_base"
LIVE_LISTING_ARGUMENTS = (API_KEY_ARGUMENT, API_BASE_ARGUMENT)
LIVE_LISTING_TIMEOUT_SECONDS = 30.0

CREATOR_PREFIXED_PROVIDER_TYPES = frozenset(
    {ProviderType.OPENROUTER, ProviderType.VERCEL_AI_GATEWAY}
)

KnownT = TypeVar("KnownT")


def _bare_model_id(model_id: str, prefixes: tuple[str, ...]) -> str:
    for prefix in prefixes:
        if model_id.startswith(f"{prefix}/"):
            return model_id.removeprefix(f"{prefix}/")
    return model_id


def _is_cost_provider_match(litellm_provider: object, spec: ProviderTypeSpec) -> bool:
    if not isinstance(litellm_provider, str):
        return False
    return any(
        litellm_provider == cost_provider or litellm_provider.startswith(f"{cost_provider}-")
        for cost_provider in spec.model_cost_providers
    )


def _per_million(cost_per_token: object) -> float | None:
    if not isinstance(cost_per_token, int | float):
        return None
    return float(cost_per_token) * TOKENS_PER_MILLION


def _per_thousand(cost_per_query: object) -> float | None:
    if not isinstance(cost_per_query, int | float):
        return None
    return float(cost_per_query) * QUERIES_PER_THOUSAND


def _routing_prefixes(spec: ProviderTypeSpec, capability: ProviderCapability) -> tuple[str, ...]:
    routing_prefix = spec.model_routing_prefix_for(capability)
    return tuple(prefix for prefix in (routing_prefix, *spec.model_cost_providers) if prefix)


def _model_cost_ids(
    spec: ProviderTypeSpec, capability: ProviderCapability, model: str
) -> tuple[str, ...]:
    return (*(f"{prefix}/{model}" for prefix in _routing_prefixes(spec, capability)), model)


def _model_cost_details(
    spec: ProviderTypeSpec, capability: ProviderCapability, model: str
) -> Mapping[str, object] | None:
    model_cost = get_litellm().model_cost
    for catalog_id in _model_cost_ids(spec, capability, model):
        model_details = model_cost.get(catalog_id)
        if isinstance(model_details, Mapping):
            return model_details
    return None


def tool_calling_support(provider_type: ProviderType, model: str) -> bool | None:
    spec = provider_type_spec(provider_type)
    model_cost = get_litellm().model_cost
    for catalog_id in _model_cost_ids(spec, ProviderCapability.LLM, model):
        model_details = model_cost.get(catalog_id)
        supports_function_calling = (
            model_details.get("supports_function_calling")
            if isinstance(model_details, Mapping)
            else None
        )
        if isinstance(supports_function_calling, bool):
            return supports_function_calling
    return None


def _catalog_option(
    model_id: str, model_details: Mapping[str, object], capability: ProviderCapability
) -> ProviderModelOption:
    context_window_tokens = model_details.get("max_input_tokens")
    supports_tool_calling = model_details.get("supports_function_calling")
    return ProviderModelOption(
        model=model_id,
        capability=capability,
        source="catalog",
        context_window_tokens=(
            context_window_tokens if isinstance(context_window_tokens, int) else None
        ),
        input_cost_per_million_tokens=_per_million(model_details.get("input_cost_per_token")),
        output_cost_per_million_tokens=_per_million(model_details.get("output_cost_per_token")),
        cost_per_thousand_queries=_per_thousand(model_details.get("input_cost_per_query")),
        supports_tool_calling=(
            supports_tool_calling if isinstance(supports_tool_calling, bool) else None
        ),
    )


def _openrouter_default_models(settings: Settings) -> dict[ProviderCapability, str]:
    return {
        ProviderCapability.DECISION: settings.decision_model,
        ProviderCapability.EMBEDDING: settings.embedding_model,
    }


def _catalog_options(
    spec: ProviderTypeSpec, capability: ProviderCapability, settings: Settings
) -> list[ProviderModelOption]:
    # litellm's cost map lists no OpenRouter decision or embedding models: suggest the default.
    openrouter_default_model = (
        _openrouter_default_models(settings).get(capability)
        if spec.provider_type is ProviderType.OPENROUTER
        else None
    )
    if openrouter_default_model:
        return [
            ProviderModelOption(
                model=openrouter_default_model, capability=capability, source="catalog"
            )
        ]
    model_cost_mode = MODEL_COST_MODE_BY_CAPABILITY.get(capability)
    if model_cost_mode is None or not spec.model_cost_providers:
        return []
    prefixes = _routing_prefixes(spec, capability)
    options = [
        _catalog_option(_bare_model_id(model_id, prefixes), model_details, capability)
        for model_id, model_details in get_litellm().model_cost.items()
        if isinstance(model_details, Mapping)
        and model_details.get("mode") == model_cost_mode
        and _is_cost_provider_match(model_details.get("litellm_provider"), spec)
    ]
    return sorted(options, key=attrgetter("model"))


def _live_listing_arguments(
    credentials: ProviderCredentials, capability: ProviderCapability
) -> tuple[JsonObject, tuple[str, ...]]:
    call_arguments = build_litellm_arguments(
        credentials, capability, model="", timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS
    )
    listing_arguments = {
        argument_name: call_arguments.keyword_arguments[argument_name]
        for argument_name in LIVE_LISTING_ARGUMENTS
        if argument_name in call_arguments.keyword_arguments
    }
    return listing_arguments, call_arguments.secret_values


def _provider_model_ids(
    spec: ProviderTypeSpec, capability: ProviderCapability, listing_arguments: JsonObject
) -> list[str]:
    api_key = listing_arguments.get(API_KEY_ARGUMENT)
    api_base = listing_arguments.get(API_BASE_ARGUMENT)
    output_modality = OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY.get(capability)
    gateway_model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
    is_openrouter = spec.provider_type is ProviderType.OPENROUTER
    is_vercel_ai_gateway = spec.provider_type is ProviderType.VERCEL_AI_GATEWAY
    if is_openrouter and output_modality is not None and isinstance(api_key, str):
        return fetch_openrouter_model_ids(
            api_key=api_key,
            output_modality=output_modality,
            timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
        )
    if is_vercel_ai_gateway and gateway_model_type is not None and isinstance(api_key, str):
        return fetch_vercel_ai_gateway_model_ids(
            api_key=api_key,
            api_base=api_base if isinstance(api_base, str) else VERCEL_AI_GATEWAY_API_BASE,
            model_type=gateway_model_type,
            timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
        )
    return get_litellm().get_valid_models(
        check_provider_endpoint=True,
        custom_llm_provider=spec.model_routing_prefix_for(capability),
        **listing_arguments,
    )


def fetch_live_model_ids(
    credentials: ProviderCredentials, capability: ProviderCapability
) -> list[str]:
    spec = provider_type_spec(credentials.connection.provider_type)
    listing_arguments, secret_values = _live_listing_arguments(credentials, capability)
    try:
        model_ids = _provider_model_ids(spec, capability, listing_arguments)
    except (
        Exception
    ) as error:  # litellm raises provider errors from many modules without a common base
        raise LiveModelListingError(
            f"live model listing failed: {redact_secrets(str(error), secret_values)}"
        ) from None
    if not model_ids:
        raise LiveModelListingError(EMPTY_LIVE_LISTING_ERROR)
    prefixes = _routing_prefixes(spec, capability)
    return sorted(_bare_model_id(model_id, prefixes) for model_id in model_ids)


def _live_option(
    spec: ProviderTypeSpec, capability: ProviderCapability, model_id: str
) -> ProviderModelOption:
    model_details = _model_cost_details(spec, capability, model_id)
    if model_details is None:
        return ProviderModelOption(model=model_id, capability=capability, source="live")
    return _catalog_option(model_id, model_details, capability).model_copy(
        update={"source": "live"}
    )


def _live_options(
    credentials: ProviderCredentials, capability: ProviderCapability
) -> list[ProviderModelOption]:
    spec = provider_type_spec(credentials.connection.provider_type)
    model_ids = fetch_live_model_ids(credentials, capability)
    return [_live_option(spec, capability, model_id) for model_id in model_ids]


def _local_options(
    local_models: LocalModelManager, capability: ProviderCapability
) -> list[ProviderModelOption]:
    return [
        ProviderModelOption(
            model=local_model.model_id,
            capability=capability,
            source="local",
            context_window_tokens=local_model.max_sequence_tokens,
            downloaded=local_model.state is LocalModelState.READY,
            hardware=local_model.hardware,
        )
        for local_model in local_models.list_models(capability)
    ]


def _deduplicated(options: list[ProviderModelOption]) -> list[ProviderModelOption]:
    unique_options: dict[str, ProviderModelOption] = {}
    for option in options:
        unique_options.setdefault(option.model, option)
    return list(unique_options.values())


def _openrouter_model(
    spec: ProviderTypeSpec, model: str, openrouter_catalog: OpenRouterCatalog
) -> OpenRouterModelInfo | None:
    for openrouter_model_id in openrouter_model_ids(spec, model):
        openrouter_model = openrouter_catalog.models.get(openrouter_model_id)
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


def _with_openrouter_price(
    option: ProviderModelOption,
    spec: ProviderTypeSpec,
    openrouter_model: OpenRouterModelInfo | None,
) -> ProviderModelOption:
    has_price = (
        option.input_cost_per_million_tokens is not None
        or option.cost_per_thousand_queries is not None
    )
    # OpenRouter reports rerank prices as 0, so a rerank model keeps "unknown" over "free".
    is_priced_by_openrouter = (
        spec.provider_type is ProviderType.OPENROUTER
        and option.capability is not ProviderCapability.RERANK
    )
    if has_price or not is_priced_by_openrouter or openrouter_model is None:
        return option
    return option.model_copy(
        update={
            "input_cost_per_million_tokens": openrouter_model.input_cost_per_million_tokens,
            "output_cost_per_million_tokens": openrouter_model.output_cost_per_million_tokens,
        }
    )


def _openrouter_modality_options(
    capability: ProviderCapability, output_modality: str, openrouter_catalog: OpenRouterCatalog
) -> list[ProviderModelOption]:
    return [
        ProviderModelOption(model=model.model_id, capability=capability, source="catalog")
        for model in sorted(openrouter_catalog.models.values(), key=attrgetter("model_id"))
        if output_modality in model.output_modalities
    ]


def _gateway_tool_calling(
    entry: VercelAIGatewayCatalogEntry, capability: ProviderCapability
) -> bool | None:
    is_language_model = capability is ProviderCapability.LLM
    return entry.supports_tool_calling if is_language_model else None


def _gateway_catalog_option(
    entry: VercelAIGatewayCatalogEntry, capability: ProviderCapability
) -> ProviderModelOption:
    return ProviderModelOption(
        model=entry.model_id,
        capability=capability,
        source="catalog",
        context_window_tokens=entry.context_window_tokens,
        input_cost_per_million_tokens=entry.input_cost_per_million_tokens,
        output_cost_per_million_tokens=entry.output_cost_per_million_tokens,
        supports_tool_calling=_gateway_tool_calling(entry, capability),
    )


def _gateway_catalog_options(
    capability: ProviderCapability, catalog: VercelAIGatewayCatalog
) -> list[ProviderModelOption]:
    gateway_model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
    if gateway_model_type is None:
        return []
    return [
        _gateway_catalog_option(entry, capability)
        for entry in sorted(catalog.models.values(), key=attrgetter("model_id"))
        if entry.model_type == gateway_model_type
    ]


def _first_known[KnownT](preferred: KnownT | None, fallback: KnownT | None) -> KnownT | None:
    return preferred if preferred is not None else fallback


def _with_gateway_catalog_details(
    option: ProviderModelOption, spec: ProviderTypeSpec, catalog: VercelAIGatewayCatalog
) -> ProviderModelOption:
    if spec.provider_type is not ProviderType.VERCEL_AI_GATEWAY:
        return option
    entry = catalog.models.get(option.model)
    if entry is None:
        return option
    return option.model_copy(
        update={
            "context_window_tokens": _first_known(
                entry.context_window_tokens, option.context_window_tokens
            ),
            "input_cost_per_million_tokens": _first_known(
                entry.input_cost_per_million_tokens, option.input_cost_per_million_tokens
            ),
            "output_cost_per_million_tokens": _first_known(
                entry.output_cost_per_million_tokens, option.output_cost_per_million_tokens
            ),
            "supports_tool_calling": _first_known(
                _gateway_tool_calling(entry, option.capability), option.supports_tool_calling
            ),
        }
    )


def _bundled_benchmark(spec: ProviderTypeSpec, model: str) -> ModelBenchmark | None:
    benchmark = model_benchmark(model)
    names_models_by_creator = spec.provider_type in CREATOR_PREFIXED_PROVIDER_TYPES
    if benchmark is not None or not names_models_by_creator:
        return benchmark
    return model_benchmark(_bare_model_id(model, (model.split("/", 1)[0],)))


def _with_metadata(
    option: ProviderModelOption,
    spec: ProviderTypeSpec,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog: VercelAIGatewayCatalog,
) -> ProviderModelOption:
    openrouter_model = _openrouter_model(spec, option.model, openrouter_catalog)
    benchmark = _bundled_benchmark(spec, option.model) or _language_model_benchmark(
        option, openrouter_model, openrouter_catalog.retrieved_on
    )
    priced_option = _with_openrouter_price(option, spec, openrouter_model)
    detailed_option = _with_gateway_catalog_details(priced_option, spec, vercel_ai_gateway_catalog)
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
    spec = provider_type_spec(credentials.connection.provider_type)
    output_modality = OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY.get(capability)
    lists_openrouter_catalog = spec.provider_type is ProviderType.OPENROUTER and not live
    lists_gateway_catalog = spec.provider_type is ProviderType.VERCEL_AI_GATEWAY and not live
    openrouter_catalog_options = (
        _openrouter_modality_options(capability, output_modality, openrouter_catalog)
        if lists_openrouter_catalog and output_modality is not None
        else []
    )
    gateway_catalog_options = (
        _gateway_catalog_options(capability, vercel_ai_gateway_catalog)
        if lists_gateway_catalog
        else []
    )
    if spec.provider_type is ProviderType.LOCAL:
        options = _local_options(local_models, capability)
    elif openrouter_catalog_options:
        options = openrouter_catalog_options
    elif gateway_catalog_options:
        options = gateway_catalog_options
    else:
        lists_live_models = live and spec.supports_live_model_listing
        live_options = _live_options(credentials, capability) if lists_live_models else []
        options = _deduplicated([*live_options, *_catalog_options(spec, capability, settings)])
    return [
        _with_metadata(option, spec, openrouter_catalog, vercel_ai_gateway_catalog)
        for option in options
    ]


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
    is_vercel_ai_gateway = credentials.connection.provider_type is ProviderType.VERCEL_AI_GATEWAY
    vercel_ai_gateway_catalog = (
        vercel_ai_gateway_catalog_cache.catalog()
        if is_vercel_ai_gateway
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
