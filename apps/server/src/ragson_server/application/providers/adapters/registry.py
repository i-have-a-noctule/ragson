from collections.abc import Mapping

from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.chatgpt_plan import (
    ChatGPTPlanProviderAdapter,
)
from ragson_server.application.providers.adapters.litellm import LiteLLMProviderAdapter
from ragson_server.application.providers.adapters.local import LocalProviderAdapter
from ragson_server.application.providers.adapters.openrouter import OpenRouterProviderAdapter
from ragson_server.application.providers.adapters.subscription import (
    OllamaCloudProviderAdapter,
    OpenCodeGoProviderAdapter,
)
from ragson_server.application.providers.adapters.vercel_ai_gateway import (
    VercelAIGatewayProviderAdapter,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderType

DEFAULT_PROVIDER_ADAPTER: ProviderAdapter = LiteLLMProviderAdapter()

PROVIDER_ADAPTERS: Mapping[ProviderType, ProviderAdapter] = {
    ProviderType.CHATGPT_PLAN: ChatGPTPlanProviderAdapter(),
    ProviderType.LOCAL: LocalProviderAdapter(),
    ProviderType.OLLAMA_CLOUD: OllamaCloudProviderAdapter(),
    ProviderType.OPENCODE_GO: OpenCodeGoProviderAdapter(),
    ProviderType.OPENROUTER: OpenRouterProviderAdapter(),
    ProviderType.VERCEL_AI_GATEWAY: VercelAIGatewayProviderAdapter(),
}


def provider_adapter_for(provider_type: ProviderType) -> ProviderAdapter:
    return PROVIDER_ADAPTERS.get(provider_type, DEFAULT_PROVIDER_ADAPTER)
