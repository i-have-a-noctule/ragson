import re
from abc import ABC, abstractmethod
from typing import ClassVar

import httpx

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.integrations.litellm.model_catalog import provider_model_ids
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.schemas import (
    LiveListingAccess,
    ModelListingRequest,
    ProviderBuildDependencies,
    ProviderCatalogs,
)
from ragson_server.application.providers.errors import LiveModelListingError
from ragson_server.application.providers.model_options import (
    EMPTY_LIVE_LISTING_ERROR,
    bare_model_id,
    configured_option,
    cost_map_catalog_options,
    deduplicated,
    live_listing_arguments,
    live_option,
    routing_prefixes,
)
from ragson_server.application.providers.schemas import ModelVerification, ProviderModelOption
from ragson_server.application.providers.verification_outcomes import unverified
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.connections.credentials import (
    configured_model_ids,
    configured_model_price,
)
from ragson_server.infrastructure.connections.schemas import OpenRouterModelInfo

# Direct providers name versions with dashes (claude-opus-5-5); OpenRouter uses dots (5.5).
DASH_BETWEEN_DIGITS = re.compile(r"(?<=\d)-(?=\d)")


class ProviderAdapter(ABC):
    """What depends on the provider type. The LiteLLM adapter serves every type with no adapter."""

    names_models_by_creator: ClassVar[bool] = False
    reads_vercel_ai_gateway_catalog: ClassVar[bool] = False
    requires_downloaded_model: ClassVar[bool] = False
    allows_user_connections: ClassVar[bool] = True

    @abstractmethod
    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None,
    ) -> LanguageModel: ...

    @abstractmethod
    def build_embedding_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingModel: ...

    def build_embedding_batch_client(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingBatchClient | None:
        return None

    @abstractmethod
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker: ...

    @abstractmethod
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel: ...

    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        spec = request.spec
        lists_live_models = request.live and spec.supports_live_model_listing
        live_options = (
            [
                live_option(spec, request.capability, model_id)
                for model_id in await self.fetch_live_model_ids(
                    request.credentials, request.capability, request.access
                )
            ]
            if lists_live_models
            else []
        )
        connection_settings = request.credentials.connection.settings
        configured_options = [
            configured_option(
                spec,
                request.capability,
                model_id,
                connection_price=configured_model_price(connection_settings, model_id),
            )
            for model_id in configured_model_ids(connection_settings, request.capability)
        ]
        catalog_options = [] if configured_options else self.catalog_options(request)
        return deduplicated([*configured_options, *live_options, *catalog_options])

    def catalog_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        return cost_map_catalog_options(request.spec, request.capability)

    async def fetch_live_model_ids(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        access: LiveListingAccess,
    ) -> list[str]:
        spec = provider_type_spec(credentials.connection.provider_type)
        listing_arguments, secret_values = live_listing_arguments(credentials, capability)
        try:
            model_ids = await self._live_model_ids(
                spec, capability, listing_arguments, access.http_client
            )
        # litellm raises provider errors from many modules without a common base
        except Exception as error:
            raise LiveModelListingError(
                f"live model listing failed: {redact_secrets(str(error), secret_values)}"
            ) from None
        if not model_ids:
            raise LiveModelListingError(EMPTY_LIVE_LISTING_ERROR)
        prefixes = routing_prefixes(spec, capability)
        return sorted(bare_model_id(model_id, prefixes) for model_id in model_ids)

    async def _live_model_ids(
        self,
        spec: ProviderTypeSpec,
        capability: ProviderCapability,
        listing_arguments: JsonObject,
        http_client: httpx.AsyncClient,
    ) -> list[str]:
        # litellm has no async version of this listing.
        return await run_blocking(
            BlockingPool.SYNC_STORE,
            provider_model_ids,
            custom_llm_provider=spec.model_routing_prefix_for(capability),
            listing_arguments=listing_arguments,
        )

    def with_provider_details(
        self,
        option: ProviderModelOption,
        *,
        openrouter_model: OpenRouterModelInfo | None,
        request: ModelListingRequest,
    ) -> ProviderModelOption:
        return option

    def verify_model(
        self, capability: ProviderCapability, model: str, catalogs: ProviderCatalogs
    ) -> ModelVerification:
        return unverified("This provider has no model catalog to check against.")

    def openrouter_model_ids(self, spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
        if spec.openrouter_creator is None:
            return ()
        bare_model = model.split("/", 1)[-1]
        dotted_model = DASH_BETWEEN_DIGITS.sub(".", bare_model)
        candidates = (
            f"{spec.openrouter_creator}/{bare_model}",
            f"{spec.openrouter_creator}/{dotted_model}",
        )
        return tuple(dict.fromkeys(candidates))
