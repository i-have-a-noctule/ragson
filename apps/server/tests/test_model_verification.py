import pytest

from ragson_server.application.providers.model_verification import verify_catalog_model
from ragson_server.application.providers.schemas import (
    ModelVerificationStatus,
    OpenRouterCatalog,
    VercelAIGatewayCatalog,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType
from ragson_server.infrastructure.connections.schemas import (
    OpenRouterModelInfo,
    VercelAIGatewayCatalogEntry,
)

EMPTY_OPENROUTER = OpenRouterCatalog()
EMPTY_GATEWAY = VercelAIGatewayCatalog()


def openrouter_model(model_id: str, *output_modalities: str) -> OpenRouterModelInfo:
    return OpenRouterModelInfo(
        model_id=model_id,
        input_cost_per_million_tokens=None,
        output_cost_per_million_tokens=None,
        intelligence_index=None,
        output_modalities=output_modalities,
    )


def gateway_model(model_id: str, model_type: str | None) -> VercelAIGatewayCatalogEntry:
    return VercelAIGatewayCatalogEntry(
        model_id=model_id,
        model_type=model_type,
        context_window_tokens=None,
        input_cost_per_million_tokens=None,
        output_cost_per_million_tokens=None,
        supports_tool_calling=None,
    )


OPENROUTER = OpenRouterCatalog(
    models={
        model.model_id: model
        for model in (
            openrouter_model("openai/gpt-6-luna", "text"),
            openrouter_model("~typesafe/jev-latest", "decisions"),
            openrouter_model("cohere/rerank-5-fast", "rerank"),
        )
    }
)
GATEWAY = VercelAIGatewayCatalog(
    models={
        model.model_id: model
        for model in (
            gateway_model("openai/gpt-6-luna", "language"),
            gateway_model("openai/text-embedding-3-small", "embedding"),
        )
    }
)


def verify(provider_type: ProviderType, capability: ProviderCapability, model: str):
    return verify_catalog_model(
        provider_type,
        capability,
        model,
        openrouter_catalog=OPENROUTER,
        vercel_ai_gateway_catalog=GATEWAY,
    )


@pytest.mark.parametrize(
    ("capability", "model"),
    [
        (ProviderCapability.LLM, "openai/gpt-6-luna"),
        (ProviderCapability.DECISION, "~typesafe/jev-latest"),
        (ProviderCapability.RERANK, "cohere/rerank-5-fast"),
        (ProviderCapability.LLM, "openai/gpt-6-luna:nitro"),
    ],
)
def test_openrouter_verifies_a_listed_model_of_the_right_kind(
    capability: ProviderCapability, model: str
):
    assert verify(ProviderType.OPENROUTER, capability, model).status is (
        ModelVerificationStatus.VERIFIED
    )


def test_openrouter_rejects_an_unlisted_model_with_the_reason():
    verification = verify(ProviderType.OPENROUTER, ProviderCapability.LLM, "openai/gpt-typo")

    assert verification.status is ModelVerificationStatus.NOT_FOUND
    assert verification.reason == "OpenRouter does not list the model openai/gpt-typo."


def test_openrouter_rejects_a_listed_model_used_for_the_wrong_role():
    verification = verify(
        ProviderType.OPENROUTER, ProviderCapability.EMBEDDING, "openai/gpt-6-luna"
    )

    assert verification.status is ModelVerificationStatus.NOT_FOUND
    assert verification.reason == (
        "OpenRouter lists openai/gpt-6-luna, but not for the embedding role."
    )


def test_gateway_verifies_by_model_type_and_rejects_unlisted_models():
    embedding = verify(
        ProviderType.VERCEL_AI_GATEWAY,
        ProviderCapability.EMBEDDING,
        "openai/text-embedding-3-small",
    )
    unlisted = verify(ProviderType.VERCEL_AI_GATEWAY, ProviderCapability.LLM, "openai/nope")

    assert embedding.status is ModelVerificationStatus.VERIFIED
    assert unlisted.status is ModelVerificationStatus.NOT_FOUND


def test_a_missing_catalog_or_role_leaves_the_model_unverified_not_rejected():
    no_catalog = verify_catalog_model(
        ProviderType.OPENROUTER,
        ProviderCapability.LLM,
        "openai/gpt-6-luna",
        openrouter_catalog=EMPTY_OPENROUTER,
        vercel_ai_gateway_catalog=EMPTY_GATEWAY,
    )
    gateway_decision = verify(
        ProviderType.VERCEL_AI_GATEWAY, ProviderCapability.DECISION, "typesafe-ai/jev"
    )
    other_provider = verify(ProviderType.ANTHROPIC, ProviderCapability.LLM, "claude-haiku-5.5")

    assert no_catalog.status is ModelVerificationStatus.UNVERIFIED
    assert gateway_decision.status is ModelVerificationStatus.UNVERIFIED
    assert other_provider.status is ModelVerificationStatus.UNVERIFIED
