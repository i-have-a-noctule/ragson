from typing import ClassVar, override

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.adapters.base import ProviderAdapter
from ragson_server.application.providers.adapters.schemas import (
    ModelListingRequest,
    ProviderBuildDependencies,
    ProviderCatalogs,
)
from ragson_server.application.providers.schemas import ModelVerification, ProviderModelOption
from ragson_server.application.providers.verification_outcomes import VERIFIED
from ragson_server.infrastructure.catalogs.local_model_catalog import local_model_spec
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderCredentials
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.local_models.schemas import LocalModelState


class LocalProviderAdapter(ProviderAdapter):
    """Models that run on this machine through sentence-transformers, imported only when used."""

    requires_downloaded_model: ClassVar[bool] = True
    allows_user_connections: ClassVar[bool] = False

    @override
    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None,
    ) -> LanguageModel:
        raise InvalidConnectionConfigurationError("local models cannot write answers")

    @override
    def build_embedding_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> EmbeddingModel:
        from ragson_sdk.integrations.sentence_transformers.embedding_model import (  # noqa: PLC0415
            SentenceTransformersEmbeddingModel,
        )

        spec = local_model_spec(model)
        trusts_remote_code = bool(
            spec
            and spec.requires_remote_code
            and dependencies.local_models.remote_code_accepted(model)
        )
        return SentenceTransformersEmbeddingModel(
            model_name=model,
            batch_size=dependencies.settings.embedding_batch_size,
            query_prompt_name=spec.query_prompt_name if spec else None,
            query_prefix=spec.query_prefix if spec else None,
            document_prefix=spec.document_prefix if spec else None,
            trust_remote_code=trusts_remote_code,
            supports_late_chunking=spec.supports_late_chunking if spec else False,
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
        from ragson_sdk.integrations.sentence_transformers.cross_encoder_reranker import (  # noqa: PLC0415
            CrossEncoderReranker,
        )

        return CrossEncoderReranker(model_name=model, tracing=tracing)

    @override
    def build_decision_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        dependencies: ProviderBuildDependencies,
        tracing: TracingRuntime | None,
    ) -> DecisionModel:
        raise InvalidConnectionConfigurationError("local models cannot serve decisions")

    @override
    async def listed_options(self, request: ModelListingRequest) -> list[ProviderModelOption]:
        local_models = await run_blocking(
            BlockingPool.FILES_AND_CPU, request.local_models.list_models, request.capability
        )
        return [
            ProviderModelOption(
                model=local_model.model_id,
                capability=request.capability,
                source="local",
                context_window_tokens=local_model.max_sequence_tokens,
                downloaded=local_model.state is LocalModelState.READY,
                hardware=local_model.hardware,
            )
            for local_model in local_models
        ]

    @override
    def verify_model(
        self, capability: ProviderCapability, model: str, catalogs: ProviderCatalogs
    ) -> ModelVerification:
        return VERIFIED
