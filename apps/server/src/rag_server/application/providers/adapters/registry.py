from collections.abc import Mapping

from rag_server.application.providers.adapters.base import ProviderAdapter
from rag_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from rag_server.application.providers.adapters.local import LocalProviderAdapter
from rag_server.application.providers.adapters.openrouter import OpenRouterProviderAdapter
from rag_server.application.providers.adapters.vercel_ai_gateway import (
    VercelAIGatewayProviderAdapter,
)
from rag_server.infrastructure.catalogs.schemas import ProviderType

DEFAULT_PROVIDER_ADAPTER: ProviderAdapter = LiteLLMProviderAdapter()

PROVIDER_ADAPTERS: Mapping[ProviderType, ProviderAdapter] = {
    ProviderType.LOCAL: LocalProviderAdapter(),
    ProviderType.OPENROUTER: OpenRouterProviderAdapter(),
    ProviderType.VERCEL_AI_GATEWAY: VercelAIGatewayProviderAdapter(),
}


def provider_adapter_for(provider_type: ProviderType) -> ProviderAdapter:
    return PROVIDER_ADAPTERS.get(provider_type, DEFAULT_PROVIDER_ADAPTER)
