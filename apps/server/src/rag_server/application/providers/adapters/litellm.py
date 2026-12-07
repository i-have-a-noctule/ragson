from typing import override

from rag_sdk.decisions.base import DecisionModel
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from rag_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from rag_sdk.integrations.litellm.reranker import LiteLLMReranker
from rag_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from rag_sdk.reranking.base import Reranker
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.providers.adapters.base import ProviderAdapter
from rag_server.application.providers.adapters.schemas import ProviderBuildDependencies
from rag_server.application.providers.call_arguments import build_litellm_arguments
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderCredentials


def litellm_arguments(
    credentials: ProviderCredentials,
    capability: ProviderCapability,
    model: str,
    settings: Settings,
) -> LiteLLMCallArguments:
    return build_litellm_arguments(
        credentials, capability, model, timeout_seconds=settings.provider_request_timeout_seconds
    )


class LiteLLMProviderAdapter(ProviderAdapter):
    @override
    def build_embedding_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingModel:
        settings = dependencies.settings
        return LiteLLMEmbeddingModel(
            call_arguments=litellm_arguments(
                credentials, ProviderCapability.EMBEDDING, model, settings
            ),
            display_model_name=model,
            batch_size=settings.embedding_batch_size,
            max_attempts=settings.provider_max_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )

    @override
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker:
        settings = dependencies.settings
        return LiteLLMReranker(
            call_arguments=litellm_arguments(
                credentials, ProviderCapability.RERANK, model, settings
            ),
            display_model_name=model,
            max_attempts=settings.provider_max_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )

    @override
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel:
        settings = dependencies.settings
        return LiteLLMDecisionModel(
            call_arguments=litellm_arguments(
                credentials, ProviderCapability.DECISION, model, settings
            ),
            display_model_name=model,
            max_attempts=settings.provider_max_attempts,
            random_seed=settings.execution_random_seed,
            tracing=tracing,
        )
