from ragson_server.application.providers.schemas import ModelVerification, ModelVerificationStatus
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability

CAPABILITY_NOUNS: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "LLM",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "rerank",
    ProviderCapability.DECISION: "decision",
    ProviderCapability.DOCUMENT_PARSER: "document parser",
}

VERIFIED = ModelVerification(status=ModelVerificationStatus.VERIFIED)


def unverified(reason: str) -> ModelVerification:
    return ModelVerification(status=ModelVerificationStatus.UNVERIFIED, reason=reason)


def not_found(reason: str) -> ModelVerification:
    return ModelVerification(status=ModelVerificationStatus.NOT_FOUND, reason=reason)
