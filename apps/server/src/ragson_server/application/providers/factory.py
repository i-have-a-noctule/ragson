from functools import partial
from typing import Protocol

import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.connections.client_cache import ClientCache
from ragson_server.application.document_parses.factory import build_document_parser
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import (
    ChatGPTTokens,
    ProviderBuildDependencies,
    SubscriptionCatalogs,
)
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager

MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY = 32


class ModelBuilder[ModelT](Protocol):
    def __call__(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> ModelT: ...


class ProviderFactory:
    """Builds run off the event loop: the first local model imports torch for several seconds."""

    def __init__(
        self,
        *,
        connections: ProviderConnectionService,
        local_models: LocalModelManager,
        tracing: TracingRuntime,
        settings: Settings,
        call_attempts: CallAttempts,
        http_client: httpx.AsyncClient,
        chatgpt_tokens: ChatGPTTokens,
        subscription_catalogs: SubscriptionCatalogs,
    ) -> None:
        self._connections = connections
        self._local_models = local_models
        self._tracing = tracing
        self._http_client = http_client
        self._settings = settings
        self._dependencies = ProviderBuildDependencies(
            settings=settings,
            local_models=local_models,
            call_attempts=call_attempts,
            http_client=http_client,
            chatgpt_tokens=chatgpt_tokens,
            subscription_catalogs=subscription_catalogs,
        )
        self._language_models: ClientCache[ResolvedRoleKey, LanguageModel] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        self._embedding_models: ClientCache[ResolvedRoleKey, EmbeddingModel] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        self._embedding_batch_clients: ClientCache[ResolvedRoleKey, EmbeddingBatchClient | None] = (
            ClientCache(maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY)
        )
        self._rerankers: ClientCache[ResolvedRoleKey, Reranker] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        self._evidence_judges: ClientCache[ResolvedRoleKey, Reranker] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        self._decision_models: ClientCache[ResolvedRoleKey, DecisionModel] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        connections.add_change_listener(self.evict_connection)
        for provider_type, catalog in subscription_catalogs.items():
            catalog.add_refresh_listener(partial(self._evict_provider_type, provider_type))

    async def language_model(self, key: ResolvedRoleKey) -> LanguageModel:
        return await self._language_models.get_or_build(
            key, partial(self._built_for, key, self.build_language_model)
        )

    async def embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel:
        return await self._embedding_models.get_or_build(
            key, partial(self._built_for, key, self.build_embedding_model)
        )

    async def embedding_batch_client(self, key: ResolvedRoleKey) -> EmbeddingBatchClient | None:
        if not self._settings.embedding_batches_enabled:
            return None
        return await self._embedding_batch_clients.get_or_build(
            key, partial(self._built_for, key, self.build_embedding_batch_client)
        )

    async def reranker(self, key: ResolvedRoleKey) -> Reranker:
        return await self._rerankers.get_or_build(
            key, partial(self._built_for, key, self.build_reranker)
        )

    async def evidence_judge_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return await self._evidence_judges.get_or_build(key, partial(self._evidence_judge, key))

    async def decision_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return DecisionReranker(
            decision_model=await self.decision_model(key), tracing=self._tracing
        )

    async def decision_model(self, key: ResolvedRoleKey) -> DecisionModel:
        return await self._decision_models.get_or_build(
            key, partial(self._built_for, key, self.build_decision_model)
        )

    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None = None,
    ) -> LanguageModel:
        return self._adapter_for(credentials).build_language_model(
            credentials,
            model,
            dependencies=self._dependencies,
            tracing=tracing,
            generation_options=generation_options,
        )

    def build_embedding_model(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> EmbeddingModel:
        return self._adapter_for(credentials).build_embedding_model(
            credentials, model, dependencies=self._dependencies, tracing=tracing
        )

    def build_embedding_batch_client(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> EmbeddingBatchClient | None:
        return self._adapter_for(credentials).build_embedding_batch_client(
            credentials, model, dependencies=self._dependencies, tracing=tracing
        )

    def build_reranker(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> Reranker:
        return self._adapter_for(credentials).build_reranker(
            credentials, model, dependencies=self._dependencies, tracing=tracing
        )

    def build_decision_model(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> DecisionModel:
        return self._adapter_for(credentials).build_decision_model(
            credentials, model, dependencies=self._dependencies, tracing=tracing
        )

    def build_document_parser(
        self, credentials: ProviderCredentials, model: str | None, *, tracing: TracingRuntime | None
    ) -> RemoteDocumentConverter:
        return build_document_parser(
            credentials,
            model,
            http_client=self._http_client,
            call_attempts=self._dependencies.call_attempts,
            tracing=tracing,
        )

    async def document_parser(
        self, connection_id: str, model: str | None
    ) -> RemoteDocumentConverter:
        return self.build_document_parser(
            await self._connections.get_credentials(connection_id), model, tracing=self._tracing
        )

    async def fetch_live_model_ids(
        self, credentials: ProviderCredentials, capability: ProviderCapability
    ) -> list[str]:
        return await self._adapter_for(credentials).fetch_live_model_ids(
            credentials, capability, self._dependencies.live_listing
        )

    def _adapter_for(self, credentials: ProviderCredentials) -> ProviderAdapter:
        return provider_adapter_for(credentials.connection.provider_type)

    async def evict_connection(self, connection_id: str) -> None:
        for cache in (
            self._language_models,
            self._embedding_models,
            self._embedding_batch_clients,
            self._rerankers,
            self._evidence_judges,
            self._decision_models,
        ):
            await cache.evict(partial(_belongs_to_connection, connection_id))

    async def _evict_provider_type(self, provider_type: ProviderType) -> None:
        """A cached model keeps the price of its build, so new facts need a new build."""
        for connection in await self._connections.list_connections():
            if connection.provider_type is provider_type:
                await self.evict_connection(connection.connection_id)

    async def _current_credentials(self, key: ResolvedRoleKey) -> ProviderCredentials:
        credentials = await self._connections.get_credentials(key.connection_id)
        if credentials.connection.revision != key.revision:
            raise UnknownConnectionError(
                connection_id=key.connection_id, domain=self._connections.domain
            )
        return credentials

    async def _built_for[ModelT](self, key: ResolvedRoleKey, build: ModelBuilder[ModelT]) -> ModelT:
        credentials = await self._current_credentials(key)
        subscription_catalog = self._dependencies.subscription_catalogs.get(
            credentials.connection.provider_type
        )
        if subscription_catalog is not None:
            await subscription_catalog.loaded()
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            build,
            credentials,
            key.model,
            tracing=self._tracing,
        )

    async def _evidence_judge(self, key: ResolvedRoleKey) -> Reranker:
        return EvidenceJudgeReranker(
            judge_language_model=await self.language_model(key), tracing=self._tracing
        )


def _belongs_to_connection(connection_id: str, key: ResolvedRoleKey) -> bool:
    return key.connection_id == connection_id
