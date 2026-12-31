from operator import attrgetter
from typing import ClassVar, override

import httpx
from pydantic import SecretStr

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.integrations.openrouter.embedding_batch_client import OpenRouterEmbeddingBatchClient
from ragson_sdk.integrations.openrouter.reranker import OpenRouterReranker
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from ragson_server.application.providers.adapters.schemas import (
    ModelListingRequest,
    ProviderBuildDependencies,
    ProviderCatalogs,
)
from ragson_server.application.providers.model_options import (
    API_KEY_ARGUMENT,
    LIVE_LISTING_TIMEOUT_SECONDS,
)
from ragson_server.application.providers.schemas import (
    ModelVerification,
    OpenRouterCatalog,
    ProviderModelOption,
)
from ragson_server.application.providers.verification_outcomes import (
    CAPABILITY_NOUNS,
    VERIFIED,
    not_found,
    unverified,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.credentials import API_KEY_FIELD
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.connections.openrouter_models import fetch_openrouter_model_ids
from ragson_server.infrastructure.connections.schemas import OpenRouterModelInfo

# OpenRouter's /models filter names each kind of model by what it outputs.
OPENROUTER_LISTED_MODALITY_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.EMBEDDING: "embeddings",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "decisions",
}
OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "text",
    **OPENROUTER_LISTED_MODALITY_BY_CAPABILITY,
}
# OpenRouter routing suffixes (":nitro", ":floor", ":online") are not catalog entries.
OPENROUTER_VARIANT_SEPARATOR = ":"
OPENROUTER_ROUTING_PREFIX = "openrouter/"


def _default_models(settings: Settings) -> dict[ProviderCapability, str]:
    return {
        ProviderCapability.DECISION: settings.decision_model,
        ProviderCapability.EMBEDDING: settings.embedding_model,
    }


def _modality_options(
    capability: ProviderCapability, output_modality: str, catalog: OpenRouterCatalog
) -> list[ProviderModelOption]:
    return [
        ProviderModelOption(model=model.model_id, capability=capability, source="catalog")
        for model in sorted(catalog.models.values(), key=attrgetter("model_id"))
        if output_modality in model.output_modalities
    ]


def _verify_in_catalog(
    capability: ProviderCapability, model: str, catalog: OpenRouterCatalog
) -> ModelVerification:
    if not catalog.models:
        return unverified("The OpenRouter model catalog could not be loaded.")
    base_model = model.split(OPENROUTER_VARIANT_SEPARATOR, maxsplit=1)[0]
    entry = catalog.models.get(model) or catalog.models.get(base_model)
    if entry is None:
        return not_found(f"OpenRouter does not list the model {model}.")
    modality = OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY[capability]
    if entry.output_modalities and modality not in entry.output_modalities:
        return not_found(
            f"OpenRouter lists {model}, but not for the {CAPABILITY_NOUNS[capability]} role."
        )
    return VERIFIED


def _api_key(credentials: ProviderCredentials) -> SecretStr:
    api_key = credentials.secret_values.get(API_KEY_FIELD)
    if api_key is None:
        raise InvalidConnectionConfigurationError("the OpenRouter connection has no API key")
    return api_key


class OpenRouterProviderAdapter(LiteLLMProviderAdapter):
    names_models_by_creator: ClassVar[bool] = True

    @override
    def build_embedding_batch_client(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingBatchClient | None:
        settings = dependencies.settings
        return OpenRouterEmbeddingBatchClient(
            http_client=dependencies.http_client,
            api_key=_api_key(credentials),
            model=model.removeprefix(OPENROUTER_ROUTING_PREFIX),
            texts_per_request=settings.embedding_batch_size,
            timeout_seconds=settings.provider_request_timeout_seconds,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )

    @override
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker:
        settings = dependencies.settings
        return OpenRouterReranker(
            http_client=dependencies.http_client,
            api_key=_api_key(credentials),
            model=model,
            timeout_seconds=settings.provider_request_timeout_seconds,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )

    @override
    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        output_modality = OPENROUTER_LISTED_MODALITY_BY_CAPABILITY.get(request.capability)
        if not request.live and output_modality is not None:
            catalog_options = _modality_options(
                request.capability, output_modality, request.catalogs.openrouter
            )
            if catalog_options:
                return catalog_options
        return await super().listed_options(request)

    @override
    def catalog_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        # litellm's cost map lists no OpenRouter decision or embedding models: suggest the default.
        default_model = _default_models(request.access.settings).get(request.capability)
        if default_model:
            return [
                ProviderModelOption(
                    model=default_model, capability=request.capability, source="catalog"
                )
            ]
        return super().catalog_options(request)

    @override
    async def _live_model_ids(
        self,
        spec: ProviderTypeSpec,
        capability: ProviderCapability,
        listing_arguments: JsonObject,
        http_client: httpx.AsyncClient,
    ) -> list[str]:
        api_key = listing_arguments.get(API_KEY_ARGUMENT)
        output_modality = OPENROUTER_LISTED_MODALITY_BY_CAPABILITY.get(capability)
        if output_modality is None or not isinstance(api_key, str):
            return await super()._live_model_ids(spec, capability, listing_arguments, http_client)
        return await fetch_openrouter_model_ids(
            http_client,
            api_key=api_key,
            output_modality=output_modality,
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
        has_price = (
            option.input_cost_per_million_tokens is not None
            or option.cost_per_thousand_queries is not None
        )
        # OpenRouter reports rerank prices as 0, so a rerank model keeps "unknown" over "free".
        is_priced_by_openrouter = option.capability is not ProviderCapability.RERANK
        if has_price or not is_priced_by_openrouter or openrouter_model is None:
            return option
        return option.model_copy(
            update={
                "input_cost_per_million_tokens": openrouter_model.input_cost_per_million_tokens,
                "output_cost_per_million_tokens": openrouter_model.output_cost_per_million_tokens,
            }
        )

    @override
    def verify_model(
        self, capability: ProviderCapability, model: str, catalogs: ProviderCatalogs
    ) -> ModelVerification:
        return _verify_in_catalog(capability, model, catalogs.openrouter)

    @override
    def openrouter_model_ids(self, spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
        return (model,)
