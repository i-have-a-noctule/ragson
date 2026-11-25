from rag_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from rag_server.application.providers.schemas import (
    ModelVerification,
    ModelVerificationStatus,
    OpenRouterCatalog,
    VercelAIGatewayCatalog,
)
from rag_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from rag_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType
from rag_server.infrastructure.connections.vercel_ai_gateway_models import (
    VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY,
)

OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "text",
    ProviderCapability.EMBEDDING: "embeddings",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "decisions",
}
# OpenRouter routing suffixes (":nitro", ":floor", ":online") are not catalog entries.
OPENROUTER_VARIANT_SEPARATOR = ":"
CAPABILITY_NOUNS: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "LLM",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "decision",
}

VERIFIED = ModelVerification(status=ModelVerificationStatus.VERIFIED)


def _unverified(reason: str) -> ModelVerification:
    return ModelVerification(status=ModelVerificationStatus.UNVERIFIED, reason=reason)


def _not_found(reason: str) -> ModelVerification:
    return ModelVerification(status=ModelVerificationStatus.NOT_FOUND, reason=reason)


def _verify_openrouter(
    capability: ProviderCapability, model: str, catalog: OpenRouterCatalog
) -> ModelVerification:
    if not catalog.models:
        return _unverified("The OpenRouter model catalog could not be loaded.")
    base_model = model.split(OPENROUTER_VARIANT_SEPARATOR, maxsplit=1)[0]
    entry = catalog.models.get(model) or catalog.models.get(base_model)
    if entry is None:
        return _not_found(f"OpenRouter does not list the model {model}.")
    modality = OPENROUTER_OUTPUT_MODALITY_BY_CAPABILITY[capability]
    if entry.output_modalities and modality not in entry.output_modalities:
        return _not_found(
            f"OpenRouter lists {model}, but not for the {CAPABILITY_NOUNS[capability]} role."
        )
    return VERIFIED


def _verify_vercel_ai_gateway(
    capability: ProviderCapability, model: str, catalog: VercelAIGatewayCatalog
) -> ModelVerification:
    model_type = VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY.get(capability)
    if model_type is None:
        return _unverified(
            f"The Vercel AI Gateway catalog lists no models for the "
            f"{CAPABILITY_NOUNS[capability]} role."
        )
    if not catalog.models:
        return _unverified("The Vercel AI Gateway model catalog could not be loaded.")
    entry = catalog.models.get(model)
    if entry is None:
        return _not_found(f"The Vercel AI Gateway does not list the model {model}.")
    if entry.model_type is not None and entry.model_type != model_type:
        return _not_found(
            f"The Vercel AI Gateway lists {model}, but not for the "
            f"{CAPABILITY_NOUNS[capability]} role."
        )
    return VERIFIED


def verify_catalog_model(
    provider_type: ProviderType,
    capability: ProviderCapability,
    model: str,
    *,
    openrouter_catalog: OpenRouterCatalog,
    vercel_ai_gateway_catalog: VercelAIGatewayCatalog,
) -> ModelVerification:
    match provider_type:
        case ProviderType.OPENROUTER:
            return _verify_openrouter(capability, model, openrouter_catalog)
        case ProviderType.VERCEL_AI_GATEWAY:
            return _verify_vercel_ai_gateway(capability, model, vercel_ai_gateway_catalog)
        case ProviderType.LOCAL:
            return VERIFIED
        case _:
            return _unverified("This provider has no model catalog to check against.")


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
