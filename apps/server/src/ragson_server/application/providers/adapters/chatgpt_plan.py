from typing import override

from pydantic import SecretStr

from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.schemas import JsonObject, ModelPrice
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.integrations.chatgpt_plan.language_model import ChatGPTPlanLanguageModel
from ragson_sdk.integrations.chatgpt_plan.model_listing import fetch_chatgpt_plan_models
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelAuthenticationError
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.schemas import (
    LiveListingAccess,
    ModelListingRequest,
    ProviderBuildDependencies,
)
from ragson_server.application.providers.errors import (
    CapabilityNotEnabledError,
    LiveModelListingError,
)
from ragson_server.application.providers.model_options import (
    EMPTY_LIVE_LISTING_ERROR,
    LIVE_LISTING_TIMEOUT_SECONDS,
    live_option,
    model_cost_details,
)
from ragson_server.application.providers.schemas import ProviderModelOption
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderCredentials


def _api_price(credentials: ProviderCredentials, model: str) -> ModelPrice | None:
    """What the same tokens cost with an API key. The plan itself has no price for a call."""
    spec = provider_type_spec(credentials.connection.provider_type)
    details = model_cost_details(spec, ProviderCapability.LLM, model)
    if details is None:
        return None
    return ModelPrice(
        input_cost_per_token=details.input_cost_per_token,
        output_cost_per_token=details.output_cost_per_token,
        cache_read_cost_per_token=details.cache_read_input_token_cost,
    )


class ChatGPTPlanProviderAdapter(ProviderAdapter):
    """The plan of a signed-in ChatGPT account. It answers prompts and does nothing else."""

    @override
    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None,
    ) -> LanguageModel:
        # The plan refuses every generation option, an output limit included.
        settings = dependencies.settings
        return ChatGPTPlanLanguageModel(
            http_client=dependencies.http_client,
            tokens=dependencies.chatgpt_tokens(credentials.connection.connection_id),
            model=model,
            timeout_seconds=settings.provider_request_timeout_seconds,
            call_attempts=dependencies.call_attempts,
            api_price=_api_price(credentials, model),
            random_seed=settings.execution_random_seed,
            api_base=settings.chatgpt_plan_api_base,
            tracing=tracing,
        )

    @override
    def build_embedding_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingModel:
        raise _not_in_the_plan(credentials, ProviderCapability.EMBEDDING)

    @override
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker:
        raise _not_in_the_plan(credentials, ProviderCapability.RERANK)

    @override
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel:
        raise _not_in_the_plan(credentials, ProviderCapability.DECISION)

    @override
    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        """Always the live list: the catalog of OpenAI holds models that a plan does not have."""
        model_ids = await self.fetch_live_model_ids(
            request.credentials, request.capability, request.access
        )
        return [live_option(request.spec, request.capability, model_id) for model_id in model_ids]

    @override
    async def fetch_live_model_ids(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        access: LiveListingAccess,
    ) -> list[str]:
        try:
            model_ids = await _account_models(credentials.connection.connection_id, access)
        except RagSdkError as error:
            raise LiveModelListingError(str(error)) from error
        if not model_ids:
            raise LiveModelListingError(EMPTY_LIVE_LISTING_ERROR)
        return model_ids


def _not_in_the_plan(
    credentials: ProviderCredentials, capability: ProviderCapability
) -> CapabilityNotEnabledError:
    return CapabilityNotEnabledError(
        connection_id=credentials.connection.connection_id, capability=capability
    )


async def _account_models(connection_id: str, access: LiveListingAccess) -> list[str]:
    tokens = access.chatgpt_tokens(connection_id)
    token = await tokens.current()
    try:
        return await _listed_models(token, access)
    except LanguageModelAuthenticationError:
        return await _listed_models(await tokens.renewed(rejected=token), access)


async def _listed_models(token: SecretStr, access: LiveListingAccess) -> list[str]:
    return await fetch_chatgpt_plan_models(
        access.http_client,
        access_token=token,
        timeout_seconds=LIVE_LISTING_TIMEOUT_SECONDS,
        api_base=access.settings.chatgpt_plan_api_base,
    )
