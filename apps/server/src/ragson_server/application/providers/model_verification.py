from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import (
    ProviderCatalogs,
    SubscriptionCatalogs,
)
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.schemas import (
    ModelVerification,
    OpenRouterCatalog,
    VercelAIGatewayCatalog,
)
from ragson_server.application.providers.subscription_catalog import (
    EMPTY_SUBSCRIPTION_CATALOG,
    SubscriptionCatalog,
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
    subscription_catalog: SubscriptionCatalog,
) -> ModelVerification:
    catalogs = ProviderCatalogs(
        openrouter=openrouter_catalog,
        vercel_ai_gateway=vercel_ai_gateway_catalog,
        subscription=subscription_catalog,
    )
    return provider_adapter_for(provider_type).verify_model(capability, model, catalogs)


class ModelVerifier:
    def __init__(
        self,
        *,
        openrouter_catalog: OpenRouterCatalogCache,
        vercel_ai_gateway_catalog: VercelAIGatewayCatalogCache,
        subscription_catalogs: SubscriptionCatalogs,
    ) -> None:
        self._openrouter_catalog = openrouter_catalog
        self._vercel_ai_gateway_catalog = vercel_ai_gateway_catalog
        self._subscription_catalogs = subscription_catalogs

    def verify(
        self, provider_type: ProviderType, capability: ProviderCapability, model: str
    ) -> ModelVerification:
        subscription_cache = self._subscription_catalogs.get(provider_type)
        return verify_catalog_model(
            provider_type,
            capability,
            model,
            openrouter_catalog=self._openrouter_catalog.catalog(),
            vercel_ai_gateway_catalog=self._vercel_ai_gateway_catalog.catalog(),
            subscription_catalog=(
                subscription_cache.catalog() if subscription_cache else EMPTY_SUBSCRIPTION_CATALOG
            ),
        )
