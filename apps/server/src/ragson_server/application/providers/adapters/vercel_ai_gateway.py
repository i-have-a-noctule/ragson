from operator import attrgetter
from typing import ClassVar, override

import httpx

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.vercel_ai_gateway.reranker import (
    VERCEL_AI_GATEWAY_API_BASE,
    VercelAIGatewayReranker,
)
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from ragson_server.application.providers.adapters.schemas import (
    ModelListingRequest,
    ProviderBuildDependencies,
    ProviderCatalogs,
)
from ragson_server.application.providers.model_options import (
    API_BASE_ARGUMENT,
    API_KEY_ARGUMENT,
    LIVE_LISTING_TIMEOUT_SECONDS,
)
from ragson_server.application.providers.schemas import (
    ModelVerification,
    ProviderModelOption,
    VercelAIGatewayCatalog,
)
from ragson_server.application.providers.verification_outcomes import (
    CAPABILITY_NOUNS,
    VERIFIED,
    not_found,
    unverified,
)
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.credentials import (
    API_BASE_FIELD,
    API_KEY_FIELD,
    validate_api_base,
)
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.connections.schemas import (
    OpenRouterModelInfo,
    VercelAIGatewayCatalogEntry,
)
from ragson_server.infrastructure.connections.vercel_ai_gateway_models import (
    VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY,
    fetch_vercel_ai_gateway_model_ids,
)

VERCEL_TO_OPENROUTER_CREATOR = {
    "alibaba": "qwen",
    "meta": "meta-llama",
    "mistral": "mistralai",
    "spacexai": "x-ai",
    "voyage": "voyageai",
    "zai": "z-ai",
}


def _supports_tool_calling(
    entry: VercelAIGatewayCatalogEntry, capability: ProviderCapability
) -> bool | None:
    is_language_model = capability is ProviderCapability.LLM
    return entry.supports_tool_calling if is_language_model else None


def _catalog_option(
    entry: VercelAIGatewayCatalogEntry, capability: ProviderCapability
) -> ProviderModelOption:
    return ProviderModelOption(
        model=entry.model_id,
        capability=capability,
        source="catalog",
        context_window_tokens=entry.context_window_tokens,
        input_cost_per_million_tokens=entry.input_cost_per_million_tokens,
        output_cost_per_million_tokens=entry.output_cost_per_million_tokens,
        supports_tool_calling=_supports_tool_calling(entry, capability),
    )


def _catalog_options(
    capability: ProviderCapability, catalog: VercelAIGatewayCatalog
) -> list[ProviderModelOption]:
    gateway_model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
    if gateway_model_type is None:
        return []
    return [
        _catalog_option(entry, capability)
        for entry in sorted(catalog.models.values(), key=attrgetter("model_id"))
        if entry.model_type == gateway_model_type
    ]


def _first_known[KnownT](preferred: KnownT | None, fallback: KnownT | None) -> KnownT | None:
    return preferred if preferred is not None else fallback


def _verify_in_catalog(
    capability: ProviderCapability, model: str, catalog: VercelAIGatewayCatalog
) -> ModelVerification:
    model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
    if model_type is None:
        return unverified(
            f"The Vercel AI Gateway catalog lists no models for the "
            f"{CAPABILITY_NOUNS[capability]} role."
        )
    if not catalog.models:
        return unverified("The Vercel AI Gateway model catalog could not be loaded.")
    entry = catalog.models.get(model)
    if entry is None:
        return not_found(f"The Vercel AI Gateway does not list the model {model}.")
    if entry.model_type is not None and entry.model_type != model_type:
        return not_found(
            f"The Vercel AI Gateway lists {model}, but not for the "
            f"{CAPABILITY_NOUNS[capability]} role."
        )
    return VERIFIED


class VercelAIGatewayProviderAdapter(LiteLLMProviderAdapter):
    names_models_by_creator: ClassVar[bool] = True
    reads_vercel_ai_gateway_catalog: ClassVar[bool] = True

    @override
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker:
        api_key = credentials.secret_values.get(API_KEY_FIELD)
        if api_key is None:
            raise InvalidConnectionConfigurationError(
                "the Vercel AI Gateway connection has no API key"
            )
        api_base = credentials.connection.settings.get(API_BASE_FIELD)
        settings = dependencies.settings
        return VercelAIGatewayReranker(
            http_client=dependencies.http_client,
            api_key=api_key,
            model=model,
            api_base=validate_api_base(api_base) if api_base else VERCEL_AI_GATEWAY_API_BASE,
            timeout_seconds=settings.provider_request_timeout_seconds,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )

    @override
    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        if not request.live:
            catalog_options = _catalog_options(
                request.capability, request.catalogs.vercel_ai_gateway
            )
            if catalog_options:
                return catalog_options
        return await super().listed_options(request)

    @override
    async def _live_model_ids(
        self,
        spec: ProviderTypeSpec,
        capability: ProviderCapability,
        listing_arguments: JsonObject,
        http_client: httpx.AsyncClient,
    ) -> list[str]:
        api_key = listing_arguments.get(API_KEY_ARGUMENT)
        api_base = listing_arguments.get(API_BASE_ARGUMENT)
        gateway_model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
        if gateway_model_type is None or not isinstance(api_key, str):
            return await super()._live_model_ids(spec, capability, listing_arguments, http_client)
        return await fetch_vercel_ai_gateway_model_ids(
            http_client,
            api_key=api_key,
            api_base=api_base if isinstance(api_base, str) else VERCEL_AI_GATEWAY_API_BASE,
            model_type=gateway_model_type,
            timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
        )

    @override
    def with_provider_details(
        self,
        option: ProviderModelOption,
        *,
        openrouter_model: OpenRouterModelInfo | None,
        request: ModelListingRequest,
    ) -> ProviderModelOption:
        entry = request.catalogs.vercel_ai_gateway.models.get(option.model)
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
                    _supports_tool_calling(entry, option.capability), option.supports_tool_calling
                ),
            }
        )

    @override
    def verify_model(
        self, capability: ProviderCapability, model: str, catalogs: ProviderCatalogs
    ) -> ModelVerification:
        return _verify_in_catalog(capability, model, catalogs.vercel_ai_gateway)

    @override
    def openrouter_model_ids(self, spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
        creator, separator, creator_model = model.partition("/")
        if not separator:
            return (model,)
        openrouter_creator = VERCEL_TO_OPENROUTER_CREATOR.get(creator, creator)
        return tuple(dict.fromkeys((model, f"{openrouter_creator}/{creator_model}")))
