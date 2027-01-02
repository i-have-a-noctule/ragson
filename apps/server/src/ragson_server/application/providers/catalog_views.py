from ragson_server.application.connections.catalog_views import (
    credential_field_views,
    environment_variables,
)
from ragson_server.application.providers.schemas import ProviderTypeView, SubscriptionView
from ragson_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG
from ragson_server.infrastructure.catalogs.schemas import ProviderTypeSpec, SubscriptionPlan


def _subscription_view(plan: SubscriptionPlan | None) -> SubscriptionView | None:
    if plan is None:
        return None
    return SubscriptionView(
        name=plan.name,
        usage_url=plan.usage_url,
        usage_rule=plan.usage_rule,
        usage_rule_url=plan.usage_rule_url,
        overage_note=plan.overage_note,
    )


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
        subscription=_subscription_view(spec.subscription),
        documentation_url=spec.documentation_url,
    )


def provider_type_views() -> list[ProviderTypeView]:
    return [provider_type_view(spec) for spec in PROVIDER_CATALOG.values()]
