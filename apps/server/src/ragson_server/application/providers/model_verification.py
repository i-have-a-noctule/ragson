from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import ProviderCatalogs
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.schemas import (
    ModelVerification,
    OpenRouterCatalog,
    VercelAIGatewayCatalog,
)
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType


def verify_catalog_model(
    provider_type: ProviderType,
    capability: ProviderCapability,
    model: str,
    *,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog: VercelAIGatewayCatalog,
) -> ModelVerification:
    catalogs = ProviderCatalogs(
        openrouter=openrouter_catalog, vercel_ai_gateway=vercel_ai_gateway_catalog
    )
    return provider_adapter_for(provider_type).verify_model(capability, model, catalogs)


class ModelVerifier:
    def __init__(
        self,
        *,
        openrouter_catalog: OpenRouterCatalogCache,
        vercel_ai_gateway_catalog: VercelAIGatewayCatalogCache,
    ) -> None:
        self._openrouter_catalog = openrouter_catalog
        self._vercel_ai_gateway_catalog = vercel_ai_gateway_catalog

    def verify(
        self, provider_type: ProviderType, capability: ProviderCapability, model: str
    ) -> ModelVerification:
        return verify_catalog_model(
            provider_type,
            capability,
            model,
            openrouter_catalog=self._openrouter_catalog.catalog(),
            vercel_ai_gateway_catalog=self._vercel_ai_gateway_catalog.catalog(),
        )
