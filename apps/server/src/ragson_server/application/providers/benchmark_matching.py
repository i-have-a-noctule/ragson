from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.infrastructure.catalogs.schemas import ProviderTypeSpec


def openrouter_model_ids(spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
    return provider_adapter_for(spec.provider_type).openrouter_model_ids(spec, model)
