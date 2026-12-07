from typing import override

from rag_sdk.integrations.vercel_ai_gateway.reranker import (
    VERCEL_AI_GATEWAY_API_BASE,
    VercelAIGatewayReranker,
)
from rag_sdk.reranking.base import Reranker
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from rag_server.application.providers.adapters.schemas import ProviderBuildDependencies
from rag_server.infrastructure.catalogs.schemas import ProviderCredentials
from rag_server.infrastructure.connections.credentials import (
    API_BASE_FIELD,
    API_KEY_FIELD,
    validate_api_base,
)
from rag_server.infrastructure.connections.errors import InvalidConnectionConfigurationError


class VercelAIGatewayProviderAdapter(LiteLLMProviderAdapter):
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
            api_key=api_key,
            model=model,
            api_base=validate_api_base(api_base) if api_base else VERCEL_AI_GATEWAY_API_BASE,
            timeout_seconds=settings.provider_request_timeout_seconds,
            max_attempts=settings.provider_max_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )
