from collections.abc import Callable, Mapping
from dataclasses import dataclass

import httpx

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.chatgpt_plan.token_source import AccessTokenSource
from ragson_server.application.providers.schemas import OpenRouterCatalog, VercelAIGatewayCatalog
from ragson_server.application.providers.subscription_catalog import (
    SubscriptionCatalog,
    SubscriptionCatalogCache,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager

# Gives the live tokens of one ChatGPT subscription connection.
ChatGPTTokens = Callable[[str], AccessTokenSource]
SubscriptionCatalogs = Mapping[ProviderType, SubscriptionCatalogCache]


@dataclass(frozen=True, slots=True)
class LiveListingAccess:
    settings: Settings
    http_client: httpx.AsyncClient
    chatgpt_tokens: ChatGPTTokens


@dataclass(frozen=True, slots=True)
class ProviderBuildDependencies:
    settings: Settings
    local_models: LocalModelManager
    call_attempts: CallAttempts
    http_client: httpx.AsyncClient
    chatgpt_tokens: ChatGPTTokens
    subscription_catalogs: SubscriptionCatalogs

    @property
    def live_listing(self) -> LiveListingAccess:
        return LiveListingAccess(
            settings=self.settings,
            http_client=self.http_client,
            chatgpt_tokens=self.chatgpt_tokens,
        )


@dataclass(frozen=True, slots=True)
class ProviderCatalogs:
    openrouter: OpenRouterCatalog
    vercel_ai_gateway: VercelAIGatewayCatalog
    subscription: SubscriptionCatalog


@dataclass(frozen=True, slots=True)
class ModelListingRequest:
    credentials: ProviderCredentials
    capability: ProviderCapability
    live: bool
    local_models: LocalModelManager
    catalogs: ProviderCatalogs
    access: LiveListingAccess

    @property
    def spec(self) -> ProviderTypeSpec:
        return provider_type_spec(self.credentials.connection.provider_type)
