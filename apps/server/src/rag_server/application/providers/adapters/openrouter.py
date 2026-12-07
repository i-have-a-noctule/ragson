from typing import override

from rag_sdk.integrations.openrouter.reranker import OpenRouterReranker
from rag_sdk.reranking.base import Reranker
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from rag_server.application.providers.adapters.schemas import ProviderBuildDependencies
from rag_server.infrastructure.catalogs.schemas import ProviderCredentials
from rag_server.infrastructure.connections.credentials import API_KEY_FIELD
from rag_server.infrastructure.connections.errors import InvalidConnectionConfigurationError


class OpenRouterProviderAdapter(LiteLLMProviderAdapter):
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
            raise InvalidConnectionConfigurationError("the OpenRouter connection has no API key")
        settings = dependencies.settings
        return OpenRouterReranker(
            api_key=api_key,
            model=model,
            timeout_seconds=settings.provider_request_timeout_seconds,
            max_attempts=settings.provider_max_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )
