from collections.abc import Mapping
from operator import attrgetter

from ragson_sdk.core.schemas import JsonObject, ModelPrice
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.application.providers.schemas import ProviderModelOption
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)

TOKENS_PER_MILLION = 1_000_000
QUERIES_PER_THOUSAND = 1_000
EMPTY_LIVE_LISTING_ERROR = "the provider listed no models; check the credentials and base URL"
MODEL_COST_MODE_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "chat",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "evaluation",
}
API_KEY_ARGUMENT = "api_key"
API_BASE_ARGUMENT = "api_base"
LIVE_LISTING_ARGUMENTS = (API_KEY_ARGUMENT, API_BASE_ARGUMENT)
LIVE_LISTING_TIMEOUT_SECONDS = 30.0


def bare_model_id(model_id: str, prefixes: tuple[str, ...]) -> str:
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


def routing_prefixes(spec: ProviderTypeSpec, capability: ProviderCapability) -> tuple[str, ...]:
    routing_prefix = spec.model_routing_prefix_for(capability)
    return tuple(prefix for prefix in (routing_prefix, *spec.model_cost_providers) if prefix)


def model_cost_ids(
    spec: ProviderTypeSpec, capability: ProviderCapability, model: str
) -> tuple[str, ...]:
    return (*(f"{prefix}/{model}" for prefix in routing_prefixes(spec, capability)), model)


def model_cost_details(
    spec: ProviderTypeSpec, capability: ProviderCapability, model: str
) -> Mapping[str, object] | None:
    model_cost = get_litellm().model_cost
    for catalog_id in model_cost_ids(spec, capability, model):
        model_details = model_cost.get(catalog_id)
        if isinstance(model_details, Mapping):
            return model_details
    return None


def catalog_option(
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


def cost_map_catalog_options(
    spec: ProviderTypeSpec, capability: ProviderCapability
) -> list[ProviderModelOption]:
    model_cost_mode = MODEL_COST_MODE_BY_CAPABILITY.get(capability)
    if model_cost_mode is None or not spec.model_cost_providers:
        return []
    prefixes = routing_prefixes(spec, capability)
    options = [
        catalog_option(bare_model_id(model_id, prefixes), model_details, capability)
        for model_id, model_details in get_litellm().model_cost.items()
        if isinstance(model_details, Mapping)
        and model_details.get("mode") == model_cost_mode
        and _is_cost_provider_match(model_details.get("litellm_provider"), spec)
    ]
    return sorted(options, key=attrgetter("model"))


def live_listing_arguments(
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


def live_option(
    spec: ProviderTypeSpec, capability: ProviderCapability, model_id: str
) -> ProviderModelOption:
    model_details = model_cost_details(spec, capability, model_id)
    if model_details is None:
        return ProviderModelOption(model=model_id, capability=capability, source="live")
    return catalog_option(model_id, model_details, capability).model_copy(update={"source": "live"})


def configured_option(
    spec: ProviderTypeSpec,
    capability: ProviderCapability,
    model_id: str,
    *,
    connection_price: ModelPrice | None,
) -> ProviderModelOption:
    """A model id the connection names; the prices it gives win over the LiteLLM catalog."""
    option = live_option(spec, capability, model_id).model_copy(update={"source": "configured"})
    if connection_price is None:
        return option
    return option.model_copy(
        update={
            "input_cost_per_million_tokens": _per_million(connection_price.input_cost_per_token),
            "output_cost_per_million_tokens": _per_million(connection_price.output_cost_per_token),
        }
    )


def deduplicated(options: list[ProviderModelOption]) -> list[ProviderModelOption]:
    unique_options: dict[str, ProviderModelOption] = {}
    for option in options:
        unique_options.setdefault(option.model, option)
    return list(unique_options.values())
