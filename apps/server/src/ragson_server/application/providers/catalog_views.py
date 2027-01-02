from ragson_server.application.connections.catalog_views import (
    credential_field_views,
    environment_variables,
)
from ragson_server.application.providers.schemas import ProviderTypeView
from ragson_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG
from ragson_server.infrastructure.catalogs.schemas import ProviderTypeSpec


def provider_type_view(spec: ProviderTypeSpec) -> ProviderTypeView:
    return ProviderTypeView(
        provider_type=spec.provider_type,
        display_name=spec.display_name,
        capabilities=sorted(spec.capabilities),
        user_selectable_capabilities=spec.user_selectable_capabilities,
        credential_fields=credential_field_views(spec),
        environment_variables=environment_variables(spec),
        supports_live_model_listing=spec.supports_live_model_listing,
        signs_in_with_browser=spec.signs_in_with_browser,
        documentation_url=spec.documentation_url,
    )


def provider_type_views() -> list[ProviderTypeView]:
    return [provider_type_view(spec) for spec in PROVIDER_CATALOG.values()]
