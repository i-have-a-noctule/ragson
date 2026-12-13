from dataclasses import dataclass

import httpx

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_server.application.providers.schemas import OpenRouterCatalog, VercelAIGatewayCatalog
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderTypeSpec,
)
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager


@dataclass(frozen=True, slots=True)
class ProviderBuildDependencies:
    settings: Settings
    local_models: LocalModelManager
    call_attempts: CallAttempts
    http_client: httpx.AsyncClient


@dataclass(frozen=True, slots=True)
class ProviderCatalogs:
    openrouter: OpenRouterCatalog
    vercel_ai_gateway: VercelAIGatewayCatalog


@dataclass(frozen=True, slots=True)
class ModelListingRequest:
    credentials: ProviderCredentials
    capability: ProviderCapability
    live: bool
    local_models: LocalModelManager
    settings: Settings
    catalogs: ProviderCatalogs
    http_client: httpx.AsyncClient

    @property
    def spec(self) -> ProviderTypeSpec:
        return provider_type_spec(self.credentials.connection.provider_type)
