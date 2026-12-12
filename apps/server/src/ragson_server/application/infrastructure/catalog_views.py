from ragson_server.application.connections.catalog_views import (
    credential_field_views,
    environment_variables,
)
from ragson_server.application.infrastructure.schemas import InfrastructureTypeView
from ragson_server.infrastructure.catalogs.infrastructure_catalog import INFRASTRUCTURE_CATALOG
from ragson_server.infrastructure.catalogs.schemas import InfrastructureTypeSpec


def infrastructure_type_view(spec: InfrastructureTypeSpec) -> InfrastructureTypeView:
    return InfrastructureTypeView(
        infrastructure_type=spec.infrastructure_type,
        kind=spec.kind,
        display_name=spec.display_name,
        credential_fields=credential_field_views(spec),
        environment_variables=environment_variables(spec),
        documentation_url=spec.documentation_url,
        server_product=spec.server_product,
        minimum_server_version=spec.minimum_server_version,
        user_creatable=spec.user_creatable,
    )


def infrastructure_type_views() -> list[InfrastructureTypeView]:
    return [infrastructure_type_view(spec) for spec in INFRASTRUCTURE_CATALOG.values()]
