from functools import partial

import httpx

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from ragson_sdk.integrations.litellm.temperature_support import accepts_temperature
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.connections.client_cache import ClientCache
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.litellm import litellm_arguments
from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import ProviderBuildDependencies
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderCredentials
from ragson_server.infrastructure.connections.credentials import configured_model_price
from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager

MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY = 32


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

    async def language_model(self, key: ResolvedRoleKey) -> LanguageModel:
        return await self._language_models.get_or_build(
            key, partial(self._traced_language_model, key)
        )

    async def embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel:
        return await self._embedding_models.get_or_build(
            key, partial(self._traced_embedding_model, key)
        )

    async def embedding_batch_client(self, key: ResolvedRoleKey) -> EmbeddingBatchClient | None:
        if not self._settings.embedding_batches_enabled:
            return None
        return await self._embedding_batch_clients.get_or_build(
            key, partial(self._traced_embedding_batch_client, key)
        )

    async def reranker(self, key: ResolvedRoleKey) -> Reranker:
        return await self._rerankers.get_or_build(key, partial(self._traced_reranker, key))

    async def evidence_judge_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return await self._evidence_judges.get_or_build(key, partial(self._evidence_judge, key))

    async def decision_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return DecisionReranker(
            decision_model=await self.decision_model(key), tracing=self._tracing
        )

    async def decision_model(self, key: ResolvedRoleKey) -> DecisionModel:
        return await self._decision_models.get_or_build(
            key, partial(self._traced_decision_model, key)
        )

    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None = None,
    ) -> LanguageModel:
        call_arguments = litellm_arguments(
            credentials, ProviderCapability.LLM, model, self._settings
        )
        return LiteLLMLanguageModel(
            call_arguments=call_arguments,
            display_model_name=model,
            call_attempts=self._dependencies.call_attempts,
            random_seed=self._settings.execution_random_seed,
            generation_options=generation_options,
            accepts_temperature=accepts_temperature(call_arguments.model),
            connection_price=configured_model_price(credentials.connection.settings, model),
            tracing=tracing,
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

    async def fetch_live_model_ids(
        self, credentials: ProviderCredentials, capability: ProviderCapability
    ) -> list[str]:
        return await self._adapter_for(credentials).fetch_live_model_ids(
            credentials, capability, self._http_client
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

    async def _current_credentials(self, key: ResolvedRoleKey) -> ProviderCredentials:
        credentials = await self._connections.get_credentials(key.connection_id)
        if credentials.connection.revision != key.revision:
            raise UnknownConnectionError(
                connection_id=key.connection_id, domain=self._connections.domain
            )
        return credentials

    async def _traced_language_model(self, key: ResolvedRoleKey) -> LanguageModel:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self.build_language_model,
            await self._current_credentials(key),
            key.model,
            tracing=self._tracing,
        )

    async def _traced_embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self.build_embedding_model,
            await self._current_credentials(key),
            key.model,
            tracing=self._tracing,
        )

    async def _traced_embedding_batch_client(
        self, key: ResolvedRoleKey
    ) -> EmbeddingBatchClient | None:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self.build_embedding_batch_client,
            await self._current_credentials(key),
            key.model,
            tracing=self._tracing,
        )

    async def _traced_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self.build_reranker,
            await self._current_credentials(key),
            key.model,
            tracing=self._tracing,
        )

    async def _evidence_judge(self, key: ResolvedRoleKey) -> Reranker:
        return EvidenceJudgeReranker(
            judge_language_model=await self.language_model(key), tracing=self._tracing
        )

    async def _traced_decision_model(self, key: ResolvedRoleKey) -> DecisionModel:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self.build_decision_model,
            await self._current_credentials(key),
            key.model,
            tracing=self._tracing,
        )


def _belongs_to_connection(connection_id: str, key: ResolvedRoleKey) -> bool:
    return key.connection_id == connection_id
