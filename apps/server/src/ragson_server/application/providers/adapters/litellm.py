from typing import override

from ragson_sdk.core.schemas import JsonObject, ModelPrice
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from ragson_sdk.integrations.litellm.embedding_batch_client import (
    BatchProvider,
    LiteLLMEmbeddingBatchClient,
)
from ragson_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.reranker import LiteLLMReranker
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from ragson_sdk.integrations.litellm.temperature_support import accepts_temperature
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.schemas import ProviderBuildDependencies
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderCredentials
from ragson_server.infrastructure.connections.credentials import configured_model_price

BATCH_PROVIDER_BY_ROUTING_PREFIX: dict[str, BatchProvider] = {"openai": "openai", "azure": "azure"}


def litellm_arguments(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str,
    settings: Settings,
) -> LiteLLMCallArguments:
    return build_litellm_arguments(
        credentials, capability, model, timeout_seconds=settings.provider_request_timeout_seconds
    )


class LiteLLMProviderAdapter(ProviderAdapter):
    def _call_arguments(
        self,
        credentials: ProviderCredentials,
        capability: ProviderCapability,
        model: str,
        dependencies: ProviderBuildDependencies,
    ) -> LiteLLMCallArguments:
        return litellm_arguments(credentials, capability, model, dependencies.settings)

    def _accepts_temperature(
        self,
        credentials: ProviderCredentials,
        call_arguments: LiteLLMCallArguments,
        model: str,
        dependencies: ProviderBuildDependencies,
    ) -> bool:
        return accepts_temperature(call_arguments.model)

    def _model_price(
        self, credentials: ProviderCredentials, model: str, dependencies: ProviderBuildDependencies
    ) -> ModelPrice | None:
        return configured_model_price(credentials.connection.settings, model)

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
        settings = dependencies.settings
        call_arguments = self._call_arguments(
            credentials, ProviderCapability.LLM, model, dependencies
        )
        return LiteLLMLanguageModel(
            call_arguments=call_arguments,
            display_model_name=model,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            generation_options=generation_options,
            accepts_temperature=self._accepts_temperature(
                credentials, call_arguments, model, dependencies
            ),
            connection_price=self._model_price(credentials, model, dependencies),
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
        settings = dependencies.settings
        return LiteLLMEmbeddingModel(
            call_arguments=self._call_arguments(
                credentials, ProviderCapability.EMBEDDING, model, dependencies
            ),
            display_model_name=model,
            batch_size=settings.embedding_batch_size,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            connection_price=self._model_price(credentials, model, dependencies),
            tracing=tracing,
        )

    @override
    def build_embedding_batch_client(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingBatchClient | None:
        spec = provider_type_spec(credentials.connection.provider_type)
        routing_prefix = spec.model_routing_prefix_for(ProviderCapability.EMBEDDING)
        batch_provider = BATCH_PROVIDER_BY_ROUTING_PREFIX.get(routing_prefix or "")
        if not spec.supports_embedding_batches or batch_provider is None:
            return None
        settings = dependencies.settings
        return LiteLLMEmbeddingBatchClient(
            call_arguments=self._call_arguments(
                credentials, ProviderCapability.EMBEDDING, model, dependencies
            ),
            display_model_name=model,
            batch_provider=batch_provider,
            texts_per_request=settings.embedding_batch_size,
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
        return LiteLLMReranker(
            call_arguments=self._call_arguments(
                credentials, ProviderCapability.RERANK, model, dependencies
            ),
            display_model_name=model,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            connection_price=self._model_price(credentials, model, dependencies),
            tracing=tracing,
        )

    @override
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel:
        settings = dependencies.settings
        return LiteLLMDecisionModel(
            call_arguments=self._call_arguments(
                credentials, ProviderCapability.DECISION, model, dependencies
            ),
            display_model_name=model,
            call_attempts=dependencies.call_attempts,
            random_seed=settings.execution_random_seed,
            connection_price=self._model_price(credentials, model, dependencies),
            tracing=tracing,
        )
