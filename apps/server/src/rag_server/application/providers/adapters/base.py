from abc import ABC, abstractmethod

from rag_sdk.decisions.base import DecisionModel
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.reranking.base import Reranker
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.providers.adapters.schemas import ProviderBuildDependencies
from rag_server.infrastructure.catalogs.schemas import ProviderCredentials


class ProviderAdapter(ABC):
    """What depends on the provider type. The LiteLLM adapter serves every type with no adapter."""

    @abstractmethod
    def build_embedding_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingModel: ...

    @abstractmethod
    def build_reranker(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> Reranker: ...

    @abstractmethod
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel: ...
