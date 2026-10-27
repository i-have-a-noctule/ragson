from functools import partial

from rag_sdk.core.schemas import JsonObject
from rag_sdk.decisions.base import DecisionModel
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.integrations.litellm.decision_model import LiteLLMDecisionModel
from rag_sdk.integrations.litellm.embedding_model import LiteLLMEmbeddingModel
from rag_sdk.integrations.litellm.language_model import LiteLLMLanguageModel
from rag_sdk.integrations.litellm.reranker import LiteLLMReranker
from rag_sdk.integrations.litellm.schemas import LiteLLMCallArguments
from rag_sdk.integrations.openrouter.reranker import OpenRouterReranker
from rag_sdk.integrations.vercel_ai_gateway.reranker import (
    VERCEL_AI_GATEWAY_API_BASE,
    VercelAIGatewayReranker,
)
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from rag_sdk.reranking.rerankers.llm_listwise import LLMListwiseReranker
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.connections.client_cache import ClientCache
from rag_server.application.providers.call_arguments import build_litellm_arguments
from rag_server.application.providers.schemas import ResolvedRoleKey
from rag_server.application.providers.service import ProviderConnectionService
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.local_model_catalog import local_model_spec
from rag_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
)
from rag_server.infrastructure.connections.credentials import (
    API_BASE_FIELD,
    API_KEY_FIELD,
    validate_api_base,
)
from rag_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    UnknownConnectionError,
)
from rag_server.infrastructure.local_models.local_model_manager import LocalModelManager

MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY = 32


class ProviderFactory:
    def __init__(
        self,
        *,
        connections: ProviderConnectionService,
        local_models: LocalModelManager,
        tracing: TracingRuntime,
        settings: Settings,
    ) -> None:
        self._connections = connections
        self._local_models = local_models
        self._tracing = tracing
        self._settings = settings
        self._language_models: ClientCache[ResolvedRoleKey, LanguageModel] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
        )
        self._embedding_models: ClientCache[ResolvedRoleKey, EmbeddingModel] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_CAPABILITY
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

    def language_model(self, key: ResolvedRoleKey) -> LanguageModel:
        return self._language_models.get_or_build(key, partial(self._traced_language_model, key))

    def embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel:
        return self._embedding_models.get_or_build(key, partial(self._traced_embedding_model, key))

    def reranker(self, key: ResolvedRoleKey) -> Reranker:
        return self._rerankers.get_or_build(key, partial(self._traced_reranker, key))

    def evidence_judge_reranker(self, key: ResolvedRoleKey) -> Reranker:
        return self._evidence_judges.get_or_build(key, partial(self._evidence_judge, key))

    def decision_model(self, key: ResolvedRoleKey) -> DecisionModel:
        return self._decision_models.get_or_build(key, partial(self._traced_decision_model, key))

    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None = None,
    ) -> LanguageModel:
        return LiteLLMLanguageModel(
            call_arguments=self._litellm_arguments(credentials, ProviderCapability.LLM, model),
            display_model_name=model,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            generation_options=generation_options,
            tracing=tracing,
        )

    def build_embedding_model(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> EmbeddingModel:
        if credentials.connection.provider_type is ProviderType.LOCAL:
            return self._local_embedding_model(model, tracing)
        return LiteLLMEmbeddingModel(
            call_arguments=self._litellm_arguments(
                credentials, ProviderCapability.EMBEDDING, model
            ),
            display_model_name=model,
            batch_size=self._settings.embedding_batch_size,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            tracing=tracing,
        )

    def build_reranker(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> Reranker:
        if credentials.connection.provider_type is ProviderType.LOCAL:
            # Deferred so torch loads only when a local reranker is built, not at server start.
            from rag_sdk.integrations.sentence_transformers.cross_encoder_reranker import (  # noqa: PLC0415
                CrossEncoderReranker,
            )

            return CrossEncoderReranker(model_name=model, tracing=tracing)
        if credentials.connection.provider_type is ProviderType.OPENROUTER:
            return self._openrouter_reranker(credentials, model, tracing=tracing)
        if credentials.connection.provider_type is ProviderType.VERCEL_AI_GATEWAY:
            return self._vercel_ai_gateway_reranker(credentials, model, tracing=tracing)
        return LiteLLMReranker(
            call_arguments=self._litellm_arguments(credentials, ProviderCapability.RERANK, model),
            display_model_name=model,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            tracing=tracing,
        )

    def _openrouter_reranker(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> Reranker:
        api_key = credentials.secret_values.get(API_KEY_FIELD)
        if api_key is None:
            raise InvalidConnectionConfigurationError("the OpenRouter connection has no API key")
        return OpenRouterReranker(
            api_key=api_key,
            model=model,
            timeout_seconds=self._settings.provider_request_timeout_seconds,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            tracing=tracing,
        )

    def _vercel_ai_gateway_reranker(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> Reranker:
        api_key = credentials.secret_values.get(API_KEY_FIELD)
        if api_key is None:
            raise InvalidConnectionConfigurationError(
                "the Vercel AI Gateway connection has no API key"
            )
        api_base = credentials.connection.settings.get(API_BASE_FIELD)
        return VercelAIGatewayReranker(
            api_key=api_key,
            model=model,
            api_base=validate_api_base(api_base) if api_base else VERCEL_AI_GATEWAY_API_BASE,
            timeout_seconds=self._settings.provider_request_timeout_seconds,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            tracing=tracing,
        )

    def build_decision_model(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> DecisionModel:
        if credentials.connection.provider_type is ProviderType.LOCAL:
            raise InvalidConnectionConfigurationError("local models cannot serve decisions")
        return LiteLLMDecisionModel(
            call_arguments=self._litellm_arguments(credentials, ProviderCapability.DECISION, model),
            display_model_name=model,
            max_attempts=self._settings.provider_max_attempts,
            random_seed=self._settings.execution_random_seed,
            tracing=tracing,
        )

    def evict_connection(self, connection_id: str) -> None:
        for cache in (
            self._language_models,
            self._embedding_models,
            self._rerankers,
            self._evidence_judges,
            self._decision_models,
        ):
            cache.evict(partial(_belongs_to_connection, connection_id))

    def _current_credentials(self, key: ResolvedRoleKey) -> ProviderCredentials:
        credentials = self._connections.get_credentials(key.connection_id)
        if credentials.connection.revision != key.revision:
            raise UnknownConnectionError(
                connection_id=key.connection_id, domain=self._connections.domain
            )
        return credentials

    def _traced_language_model(self, key: ResolvedRoleKey) -> LanguageModel:
        return self.build_language_model(
            self._current_credentials(key), key.model, tracing=self._tracing
        )

    def _traced_embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel:
        return self.build_embedding_model(
            self._current_credentials(key), key.model, tracing=self._tracing
        )

    def _traced_reranker(self, key: ResolvedRoleKey) -> Reranker:
        if key.via_fallback:
            return LLMListwiseReranker(
                language_model=self.language_model(key), tracing=self._tracing
            )
        return self.build_reranker(self._current_credentials(key), key.model, tracing=self._tracing)

    def _evidence_judge(self, key: ResolvedRoleKey) -> Reranker:
        return EvidenceJudgeReranker(
            judge_language_model=self.language_model(key), tracing=self._tracing
        )

    def _traced_decision_model(self, key: ResolvedRoleKey) -> DecisionModel:
        return self.build_decision_model(
            self._current_credentials(key), key.model, tracing=self._tracing
        )

    def _litellm_arguments(
        self, credentials: ProviderCredentials, capability: ProviderCapability, model: str
    ) -> LiteLLMCallArguments:
        return build_litellm_arguments(
            credentials,
            capability,
            model,
            timeout_seconds=self._settings.provider_request_timeout_seconds,
        )

    def _local_embedding_model(self, model: str, tracing: TracingRuntime | None) -> EmbeddingModel:
        # Deferred so torch loads only when a local embedding model is built, not at server start.
        from rag_sdk.integrations.sentence_transformers.embedding_model import (  # noqa: PLC0415
            SentenceTransformersEmbeddingModel,
        )

        spec = local_model_spec(model)
        trusts_remote_code = bool(
            spec and spec.requires_remote_code and self._local_models.remote_code_accepted(model)
        )
        return SentenceTransformersEmbeddingModel(
            model_name=model,
            batch_size=self._settings.embedding_batch_size,
            query_prompt_name=spec.query_prompt_name if spec else None,
            query_prefix=spec.query_prefix if spec else None,
            document_prefix=spec.document_prefix if spec else None,
            trust_remote_code=trusts_remote_code,
            tracing=tracing,
        )


def _belongs_to_connection(connection_id: str, key: ResolvedRoleKey) -> bool:
    return key.connection_id == connection_id
