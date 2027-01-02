import asyncio
import secrets
import shutil
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from dataclasses import replace
from datetime import timedelta
from functools import lru_cache, partial
from inspect import isawaitable
from pathlib import Path
from typing import TypeVar

import httpx
from fastapi import Depends, FastAPI, Request

from ragson_sdk.authoring.validation import BundleValidator
from ragson_sdk.authoring.validators.okflint_cli import OKFLintBundleValidator
from ragson_sdk.chunking.factory import default_chunking_config
from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.converters.image_notice import ImageNoticeConverter
from ragson_sdk.conversion.converters.passthrough import PassthroughConverter
from ragson_sdk.conversion.converters.routing import RoutingDocumentConverter
from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.blocking import BlockingPool, run_blocking, shutdown_blocking_pools
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.evaluation.base import AnswerJudge, CustomEvaluator, HallucinationDetector
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.evaluators.decision_answer_judge import DecisionAnswerJudge
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.ingestion.chunk_contexts import ChunkContextWriter
from ragson_sdk.ingestion.errors import ChunkContextModelMissingError
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionConfig
from ragson_sdk.integrations.litellm.runtime import close_litellm_clients, configure_litellm_runtime
from ragson_sdk.integrations.litellm.schemas import LiteLLMRuntimeConfig
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.schemas import CollectionManifest
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.application.auth.setup_token import (
    SETUP_PATH,
    SETUP_TOKEN_FILE_NAME,
    SetupTokenHolder,
    setup_banner,
    setup_link,
)
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.schemas import BenchmarkDownloader
from ragson_server.application.chatgpt_plan.pending_sign_ins import PendingSignIns
from ragson_server.application.chatgpt_plan.sessions import ChatGPTSessions
from ragson_server.application.chatgpt_plan.sign_in import ChatGPTSignIn
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import SecretRotationReport
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.document_parses.service import DocumentParses
from ragson_server.application.entity_graphs.registry import EntityGraphRegistry
from ragson_server.application.entity_graphs.schemas import EntityGraphModels
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.evaluation.factory import AnswerEvaluatorFactory
from ragson_server.application.execution.idle_models import release_memory_while_idle
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.execution.warm_up import (
    import_shared_numeric_package,
    start_heavy_import_warm_up,
)
from ragson_server.application.indexes.checkpoints import AppDatabaseEmbeddingBatchCheckpoints
from ragson_server.application.indexes.chunk_contexts import AppDatabaseChunkContextCache
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.errors import IndexManagementError
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.resume import IndexBuildResumption, resume_index_builds
from ragson_server.application.indexes.schemas import IndexBuildBatching
from ragson_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from ragson_server.application.infrastructure.connection_testing import (
    probe_read_only_infrastructure_connections,
)
from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.registry import DatabaseCopyTracker
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.infrastructure.schemas import (
    ResolvedInfrastructureKey,
    StoreProvenance,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.application.infrastructure.switching import (
    BOOTSTRAP_SKIPPING_ERRORS,
    KnowledgeBaseReindex,
    reindex_knowledge_bases,
)
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import BatchExecution, Experiment
from ragson_server.application.knowledge_base_drafts.errors import KnowledgeBaseDraftError
from ragson_server.application.knowledge_base_drafts.legacy_layout import (
    migrate_legacy_knowledge_bases,
)
from ragson_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from ragson_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from ragson_server.application.knowledge_base_drafts.service import discard_stale_drafts
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.knowledge_bases.collection_name_migration import (
    has_cut_index_names,
    migrate_cut_collection_names,
)
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseBootstrapStoppedError
from ragson_server.application.knowledge_bases.lexical_migration import migrate_lexical_collections
from ragson_server.application.knowledge_bases.registry import (
    KnowledgeBaseBootstrapTracker,
    available_knowledge_bases,
)
from ragson_server.application.knowledge_bases.schemas import IngestionClients
from ragson_server.application.knowledge_bases.service import text_language_of
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.mcp.activity import AgentActivityLog, RecordNames
from ragson_server.application.providers.adapters.registry import provider_adapter_for
from ragson_server.application.providers.adapters.schemas import SubscriptionCatalogs
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.application.providers.connection_testing import (
    probe_read_only_provider_connections,
)
from ragson_server.application.providers.default_reranker import ensure_default_reranker_downloaded
from ragson_server.application.providers.errors import MissingProviderRoleError, ProviderError
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.generation_settings import GenerationSettingsService
from ragson_server.application.providers.model_verification import ModelVerifier
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.registry import LocalModelDownloadRegistry
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.schemas import (
    ResolvedProviders,
    ResolvedProvidersKey,
    ResolvedRoleKey,
)
from ragson_server.application.providers.service import (
    BROKEN_DEFAULT_ERRORS,
    ProviderConnectionService,
)
from ragson_server.application.providers.subscription_catalog import SubscriptionCatalogCache
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.application.strategies.builders.registry import ensure_registries_agree
from ragson_server.application.strategies.factory import StrategyFactory
from ragson_server.application.strategies.optional_agent_tools import build_optional_agent_tools
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.testset_generation.resume import resume_testset_generations
from ragson_server.application.testset_generation.schemas import TestsetGeneration
from ragson_server.application.testset_generation.service import TestsetGenerationService
from ragson_server.application.testsets.service import (
    TestsetService,
    retire_seed_testsets,
    seed_testsets,
)
from ragson_server.config import Settings, read_provider_environment
from ragson_server.infrastructure.app_database.base import (
    AppDatabase,
    AppDatabaseOpener,
    ExperimentStore,
)
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.auth.base import AdminAccountStore
from ragson_server.infrastructure.auth.errors import AdminAccountStoreError
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.session_tokens import (
    SESSION_SIGNING_KEY_BYTES,
    SESSION_SIGNING_KEY_FILE_NAME,
    SessionTokenCodec,
)
from ragson_server.infrastructure.auth.sqlite.admin_account_store import SQLiteAdminAccountStore
from ragson_server.infrastructure.benchmarks.downloads import download_benchmark_files
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureKind,
    InfrastructureType,
    ProviderType,
)
from ragson_server.infrastructure.chatgpt_plan.host_id import chatgpt_host_id
from ragson_server.infrastructure.chatgpt_plan.oauth_client import ChatGPTOAuthClient
from ragson_server.infrastructure.connections.base import ConnectionStore
from ragson_server.infrastructure.connections.builtin_connections import builtin_connection
from ragson_server.infrastructure.connections.credentials import (
    discover_infrastructure_environment_connections,
    discover_provider_environment_connections,
)
from ragson_server.infrastructure.connections.errors import (
    ConnectionManagementError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.connections.master_keys import (
    MASTER_KEY_FILE_NAME,
    resolve_master_keys,
)
from ragson_server.infrastructure.connections.schemas import DiscoveredConnection
from ragson_server.infrastructure.connections.secret_cipher import SecretCipher, build_secret_cipher
from ragson_server.infrastructure.connections.sqlite.connection_store import SQLiteConnectionStore
from ragson_server.infrastructure.connections.subscription_models import (
    SubscriptionModelsFetcher,
    fetch_ollama_cloud_models,
    fetch_opencode_go_models,
)
from ragson_server.infrastructure.key_files import read_or_create_key
from ragson_server.infrastructure.local_models.errors import LocalModelError
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.infrastructure.testsets.errors import TestsetFileError
from ragson_server.logging_config import configure_logging, get_logger
from ragson_server.startup_banner import write_startup_banner

logger = get_logger(__name__)

MODEL_CATALOG_RETRY_AFTER = timedelta(minutes=5)
MODEL_CATALOG_TIMEOUT_SECONDS = 10.0

LOCAL_MODEL_MARKERS_DIRECTORY = "local_models"
OKFLINT_EXECUTABLE = "okflint"
BOOTSTRAP_GRACEFUL_STOP_TIMEOUT_SECONDS = 10.0
SECONDS_PER_MINUTE = 60
INDEX_BUILD_GRACEFUL_STOP_TIMEOUT_SECONDS = 10.0
SESSION_SIGNING_KEY_ENCODING = "utf-8"

# The errors each boot step declares: the step logs them and the server runs without it. Any
# other error is a bug, so it stops the boot or ends the background task with its traceback.
STALE_DRAFT_CLEANUP_ERRORS = (OSError,)
PROVIDER_PREPARATION_ERRORS = (ConnectionManagementError, ProviderError, LocalModelError, OSError)
INFRASTRUCTURE_PREPARATION_ERRORS = (
    ConnectionManagementError,
    InfrastructureError,
    AppDatabaseError,
    TestsetFileError,
    RagSdkError,
    OSError,
)
CONNECTION_TEST_ERRORS = (
    ConnectionManagementError,
    ProviderError,
    InfrastructureError,
    AppDatabaseError,
    RagSdkError,
)
RERANKER_DOWNLOAD_ERRORS = (ConnectionManagementError, ProviderError, LocalModelError, OSError)
BACKGROUND_INDEXING_ERRORS = (
    RagSdkError,
    ProviderError,
    InfrastructureError,
    ConnectionManagementError,
    AppDatabaseError,
    KnowledgeBaseDraftError,
    IndexManagementError,
    OSError,
)


@lru_cache
def get_settings() -> Settings:
    return Settings()


@lru_cache
def get_tracing() -> TracingRuntime:
    return NoopTracingRuntime()


@lru_cache
def get_local_model_manager() -> LocalModelManager:
    settings = get_settings()
    return LocalModelManager(
        marker_directory=settings.provider_connections_database_path.parent
        / LOCAL_MODEL_MARKERS_DIRECTORY
    )


@lru_cache
def get_http_client() -> httpx.AsyncClient:
    return httpx.AsyncClient()


@lru_cache
def get_connection_store() -> ConnectionStore:
    return SQLiteConnectionStore(database_path=get_settings().provider_connections_database_path)


@lru_cache
def get_secret_cipher() -> SecretCipher | None:
    settings = get_settings()
    return build_secret_cipher(
        resolve_master_keys(
            configured=settings.provider_secrets_master_keys,
            key_file=settings.auth_directory / MASTER_KEY_FILE_NAME,
        )
    )


def _generate_session_signing_key() -> bytes:
    return secrets.token_bytes(SESSION_SIGNING_KEY_BYTES)


def _session_signing_key(settings: Settings) -> bytes:
    if settings.session_signing_key is not None:
        return settings.session_signing_key.get_secret_value().encode(SESSION_SIGNING_KEY_ENCODING)
    return read_or_create_key(
        settings.auth_directory / SESSION_SIGNING_KEY_FILE_NAME,
        generate=_generate_session_signing_key,
    )


@lru_cache
def get_admin_account_store() -> AdminAccountStore:
    return SQLiteAdminAccountStore(database_path=get_settings().provider_connections_database_path)


def build_admin_auth_service(settings: Settings, store: AdminAccountStore) -> AdminAuthService:
    return AdminAuthService(
        store=store,
        hasher=BcryptPasswordHasher(),
        tokens=SessionTokenCodec(
            signing_key=_session_signing_key(settings),
            remembered_lifetime=timedelta(days=settings.session_lifetime_days),
            unremembered_lifetime=timedelta(hours=settings.session_unremembered_hours),
        ),
    )


@lru_cache
def get_admin_auth_service() -> AdminAuthService:
    return build_admin_auth_service(get_settings(), get_admin_account_store())


def get_admin_setup(request: Request) -> SetupTokenHolder:
    return request.app.state.admin_setup


@lru_cache
def openrouter_catalog_cache() -> OpenRouterCatalogCache:
    settings = get_settings()
    return OpenRouterCatalogCache(
        http_client=get_http_client(),
        refresh_after=timedelta(hours=settings.model_catalog_refresh_hours),
        retry_after=MODEL_CATALOG_RETRY_AFTER,
        timeout_seconds=MODEL_CATALOG_TIMEOUT_SECONDS,
        enabled=settings.fetch_live_model_benchmarks,
    )


@lru_cache
def vercel_ai_gateway_catalog_cache() -> VercelAIGatewayCatalogCache:
    settings = get_settings()
    return VercelAIGatewayCatalogCache(
        http_client=get_http_client(),
        refresh_after=timedelta(hours=settings.model_catalog_refresh_hours),
        retry_after=MODEL_CATALOG_RETRY_AFTER,
        timeout_seconds=MODEL_CATALOG_TIMEOUT_SECONDS,
        enabled=settings.fetch_vercel_ai_gateway_catalog,
    )


def _subscription_catalog_cache(
    settings: Settings,
    *,
    origin: str,
    models_dev_key: str,
    fetch_models: SubscriptionModelsFetcher,
) -> SubscriptionCatalogCache:
    return SubscriptionCatalogCache(
        http_client=get_http_client(),
        origin=origin,
        models_dev_origin=settings.models_dev_base,
        models_dev_key=models_dev_key,
        fetch_models=fetch_models,
        refresh_after=timedelta(hours=settings.model_catalog_refresh_hours),
        retry_after=MODEL_CATALOG_RETRY_AFTER,
        timeout_seconds=MODEL_CATALOG_TIMEOUT_SECONDS,
        enabled=settings.fetch_subscription_model_catalog,
    )


@lru_cache
def get_subscription_catalogs() -> SubscriptionCatalogs:
    """One cache of the public model list for each subscription that has one."""
    settings = get_settings()
    return {
        ProviderType.OPENCODE_GO: _subscription_catalog_cache(
            settings,
            origin=settings.opencode_go_api_base,
            models_dev_key="opencode-go",
            fetch_models=fetch_opencode_go_models,
        ),
        ProviderType.OLLAMA_CLOUD: _subscription_catalog_cache(
            settings,
            origin=settings.ollama_cloud_api_base,
            models_dev_key="ollama-cloud",
            fetch_models=fetch_ollama_cloud_models,
        ),
    }


@lru_cache
def get_provider_connection_service() -> ProviderConnectionService:
    settings = get_settings()
    return ProviderConnectionService(
        settings=settings,
        store=get_connection_store(),
        cipher=get_secret_cipher(),
        environment_connections=discover_provider_environment_connections(
            read_provider_environment()
        ),
        local_models=get_local_model_manager(),
        model_verifier=ModelVerifier(
            openrouter_catalog=openrouter_catalog_cache(),
            vercel_ai_gateway_catalog=vercel_ai_gateway_catalog_cache(),
            subscription_catalogs=get_subscription_catalogs(),
        ),
    )


@lru_cache
def get_model_call_settings_service() -> ModelCallSettingsService:
    return ModelCallSettingsService(
        open_app_database=open_app_database,
        default_attempts_per_call=get_settings().provider_max_attempts,
    )


@lru_cache
def get_generation_settings_service() -> GenerationSettingsService:
    return GenerationSettingsService(open_app_database=open_app_database)


@lru_cache
def get_chatgpt_oauth_client() -> ChatGPTOAuthClient:
    settings = get_settings()
    return ChatGPTOAuthClient(
        http_client=get_http_client(),
        host_id=partial(chatgpt_host_id, settings.auth_directory),
        auth_base=settings.chatgpt_plan_auth_base,
    )


@lru_cache
def get_chatgpt_sessions() -> ChatGPTSessions:
    return ChatGPTSessions(
        connections=get_provider_connection_service(), oauth=get_chatgpt_oauth_client()
    )


@lru_cache
def get_chatgpt_sign_in() -> ChatGPTSignIn:
    return ChatGPTSignIn(
        connections=get_provider_connection_service(),
        sessions=get_chatgpt_sessions(),
        oauth=get_chatgpt_oauth_client(),
        pending=PendingSignIns(),
    )


@lru_cache
def get_provider_factory() -> ProviderFactory:
    return ProviderFactory(
        connections=get_provider_connection_service(),
        local_models=get_local_model_manager(),
        tracing=get_tracing(),
        settings=get_settings(),
        call_attempts=CallAttempts(default=get_model_call_settings_service().attempts_per_call),
        http_client=get_http_client(),
        chatgpt_tokens=get_chatgpt_sessions().token_source,
        subscription_catalogs=get_subscription_catalogs(),
    )


@lru_cache
def get_provider_selection_resolver() -> ProviderSelectionResolver:
    return ProviderSelectionResolver(
        connections=get_provider_connection_service(), settings=get_settings()
    )


def builtin_infrastructure_connections(settings: Settings) -> tuple[DiscoveredConnection, ...]:
    return (
        builtin_connection(
            name=InfrastructureType.SQLITE.value,
            connection_type=InfrastructureType.SQLITE.value,
            display_name="SQLite (default)",
            settings={"path": str(settings.history_database_path)},
        ),
        builtin_connection(
            name=InfrastructureType.SQLITE_FTS5.value,
            connection_type=InfrastructureType.SQLITE_FTS5.value,
            display_name="SQLite FTS5 (default)",
            settings={"path": str(settings.lexical_store_path)},
        ),
    )


@lru_cache
def get_infrastructure_connection_service() -> InfrastructureConnectionService:
    settings = get_settings()
    return InfrastructureConnectionService(
        settings=settings,
        store=get_connection_store(),
        cipher=get_secret_cipher(),
        environment_connections=discover_infrastructure_environment_connections(
            read_provider_environment()
        ),
        builtin_connections=builtin_infrastructure_connections(settings),
    )


@lru_cache
def get_infrastructure_resolver() -> InfrastructureResolver:
    return InfrastructureResolver(connections=get_infrastructure_connection_service())


@lru_cache
def get_infrastructure_factory() -> InfrastructureFactory:
    return InfrastructureFactory(
        connections=get_infrastructure_connection_service(), tracing=get_tracing()
    )


async def get_client_leases() -> AsyncIterator[ClientLeases]:
    async with ClientLeases() as leases:
        yield leases


async def get_vector_store(leases: ClientLeases = Depends(get_client_leases)) -> VectorStore:
    vector_store_key = await get_infrastructure_resolver().resolve_required(
        InfrastructureKind.VECTOR_STORE
    )
    return await get_infrastructure_factory().vector_store(vector_store_key, leases)


def get_vector_store_targets(
    leases: ClientLeases = Depends(get_client_leases),
) -> VectorStoreTargets:
    return VectorStoreTargets(
        connections=get_infrastructure_connection_service(),
        factory=get_infrastructure_factory(),
        resolver=get_infrastructure_resolver(),
        leases=leases,
    )


async def get_graph_store(
    leases: ClientLeases = Depends(get_client_leases),
) -> GraphStore | None:
    graph_store_key = await get_infrastructure_resolver().resolve(InfrastructureKind.GRAPH_STORE)
    return await get_infrastructure_factory().graph_store(graph_store_key, leases)


async def get_lexical_store(leases: ClientLeases = Depends(get_client_leases)) -> LexicalStore:
    lexical_store_key = await get_infrastructure_resolver().resolve_required(
        InfrastructureKind.LEXICAL_STORE
    )
    return await get_infrastructure_factory().lexical_store(lexical_store_key, leases)


async def get_app_database(leases: ClientLeases = Depends(get_client_leases)) -> AppDatabase:
    database_key = await get_infrastructure_resolver().resolve_required(InfrastructureKind.DATABASE)
    return await get_infrastructure_factory().app_database(database_key, leases)


@asynccontextmanager
async def open_app_database() -> AsyncIterator[AppDatabase]:
    async with ClientLeases() as leases:
        yield await get_app_database(leases)


def get_app_database_opener() -> AppDatabaseOpener:
    return open_app_database


def get_default_indexes(
    app_database_opener: AppDatabaseOpener = Depends(get_app_database_opener),
) -> DefaultIndexes:
    return DefaultIndexes(open_app_database=app_database_opener)


async def get_graph_store_connection_id() -> str | None:
    graph_store_key = await get_infrastructure_resolver().resolve(InfrastructureKind.GRAPH_STORE)
    return graph_store_key.connection_id if graph_store_key is not None else None


async def _embedding_model_of_index(manifest: CollectionManifest) -> EmbeddingModel:
    resolver = get_provider_selection_resolver()
    selection = await resolver.embedding_selection_for(
        manifest.embedding_model, manifest.embedding_provider_type
    )
    return await get_provider_factory().embedding_model(await resolver.resolve_embedding(selection))


async def _entity_extraction_language_model() -> LanguageModel:
    model_key = await get_provider_selection_resolver().resolve_entity_extraction_llm()
    return await get_provider_factory().language_model(model_key)


def get_entity_graph_models() -> EntityGraphModels:
    return EntityGraphModels(
        embedding_model_of=_embedding_model_of_index,
        extraction_language_model=_entity_extraction_language_model,
    )


def get_entity_graph_registry(request: Request) -> EntityGraphRegistry:
    return request.app.state.entity_graphs


def get_entity_graphs(
    app_database_opener: AppDatabaseOpener = Depends(get_app_database_opener),
    registry: EntityGraphRegistry = Depends(get_entity_graph_registry),
    graph_store: GraphStore | None = Depends(get_graph_store),
    graph_store_connection_id: str | None = Depends(get_graph_store_connection_id),
) -> EntityGraphs:
    return EntityGraphs(
        open_app_database=app_database_opener,
        registry=registry,
        graph_store=graph_store,
        graph_store_connection_id=graph_store_connection_id,
        tracing=get_tracing(),
    )


def get_experiment_store(app_database: AppDatabase = Depends(get_app_database)) -> ExperimentStore:
    return app_database.experiments


async def get_chunk_context_language_model() -> LanguageModel:
    """Resolved when a build needs it, so a new default in Models reaches the next build."""
    try:
        model_key = await get_provider_selection_resolver().resolve_chunk_context_llm()
    except (MissingProviderRoleError, *BROKEN_DEFAULT_ERRORS) as error:
        raise ChunkContextModelMissingError() from error
    return await get_provider_factory().language_model(model_key)


async def get_execution_tuning() -> ExecutionTuning:
    settings = get_settings()
    call_settings = get_model_call_settings_service()
    await call_settings.reload()
    return ExecutionTuning(
        request_timeout_seconds=settings.provider_request_timeout_seconds,
        provider_max_attempts=call_settings.attempts_per_call(),
        max_concurrent_runs=settings.evaluation_max_concurrent_runs,
        random_seed=settings.execution_random_seed,
    )


async def get_active_infrastructure_key() -> ResolvedInfrastructureKey:
    return await get_infrastructure_resolver().resolve_strategy_key()


async def get_stores_used() -> tuple[StoreProvenance, ...]:
    return await get_infrastructure_resolver().stores_used(
        get_infrastructure_factory().server_version_of
    )


@lru_cache
def get_knowledge_base_loader() -> KnowledgeBaseLoader:
    return OKFKnowledgeBaseLoader(tracing=get_tracing())


@lru_cache
def get_document_converter() -> DocumentConverter:
    # Deferred so the anydoc and markdownify SDKs load only when a document is converted.
    from ragson_sdk.integrations.anydoc.document_converter import (  # noqa: PLC0415
        ANYDOC_FORMATS,
        AnydocDocumentConverter,
    )
    from ragson_sdk.integrations.markdownify.html_converter import (  # noqa: PLC0415
        MarkdownifyHtmlConverter,
    )

    tracing = get_tracing()
    anydoc_converter = AnydocDocumentConverter(tracing=tracing)
    passthrough_converter = PassthroughConverter(tracing=tracing)
    return RoutingDocumentConverter(
        converters_by_format={
            **dict.fromkeys(ANYDOC_FORMATS, anydoc_converter),
            DocumentFormat.HTML: MarkdownifyHtmlConverter(tracing=tracing),
            DocumentFormat.MARKDOWN: passthrough_converter,
            DocumentFormat.TEXT: passthrough_converter,
            DocumentFormat.IMAGE: ImageNoticeConverter(tracing=tracing),
        },
        tracing=tracing,
    )


@lru_cache
def get_document_parser_resolver() -> DocumentParserResolver:
    return DocumentParserResolver(
        connections=get_provider_connection_service(),
        factory=get_provider_factory(),
        roles=get_provider_selection_resolver(),
        pdf_pages=get_pdf_pages(),
        text_layer=get_document_converter,
        tracing=get_tracing(),
    )


@lru_cache
def get_pdf_pages() -> PdfPages:
    # Deferred so the PDFium library loads only when pages are counted or drawn.
    from ragson_sdk.integrations.pypdfium2.pdf_pages import PdfiumPages  # noqa: PLC0415

    return PdfiumPages()


@lru_cache
def get_document_parses() -> DocumentParses:
    return DocumentParses(
        settings=get_settings(),
        parser_of=get_document_parser_resolver().converter_for,
        pdf_pages=get_pdf_pages(),
    )


@lru_cache
def get_bundle_validators() -> tuple[BundleValidator, ...]:
    # Deferred so okf-schema loads only when a draft is validated.
    from ragson_sdk.integrations.okf_schema.bundle_validator import (  # noqa: PLC0415
        OKFSchemaBundleValidator,
    )

    tracing = get_tracing()
    okflint_executable = shutil.which(OKFLINT_EXECUTABLE)
    okflint_validators = (
        (OKFLintBundleValidator(executable=Path(okflint_executable), tracing=tracing),)
        if okflint_executable
        else ()
    )
    return (OKFSchemaBundleValidator(tracing=tracing), *okflint_validators)


@lru_cache
def get_strategy_factory() -> StrategyFactory:
    return StrategyFactory(
        knowledge_base_loader=get_knowledge_base_loader(),
        knowledge_bases_directory=get_settings().knowledge_bases_directory,
        optional_agent_tools=build_optional_agent_tools(get_settings(), get_tracing()),
        tracing=get_tracing(),
    )


async def _strategy_components_for_key(
    providers_key: ResolvedProvidersKey,
    infrastructure_key: ResolvedInfrastructureKey,
    leases: ClientLeases,
) -> StrategyComponents:
    provider_factory = get_provider_factory()
    infrastructure_factory = get_infrastructure_factory()
    return StrategyComponents(
        language_model=await provider_factory.language_model(providers_key.llm),
        judge_language_model=await provider_factory.language_model(providers_key.judge_llm),
        enrichment_language_model=await provider_factory.language_model(
            providers_key.enrichment_llm
        ),
        embedding_model=await provider_factory.embedding_model(providers_key.embedding),
        reranker=(
            await provider_factory.reranker(providers_key.rerank)
            if providers_key.rerank is not None
            else None
        ),
        decision_reranker=(
            await provider_factory.decision_reranker(providers_key.rerank_decision)
            if providers_key.rerank_decision is not None
            else None
        ),
        evidence_judge_reranker=await provider_factory.evidence_judge_reranker(
            providers_key.judge_llm
        ),
        vector_store=await infrastructure_factory.vector_store(
            infrastructure_key.vector_store, leases
        ),
        graph_store=await infrastructure_factory.graph_store(
            infrastructure_key.graph_store, leases
        ),
        lexical_store=await infrastructure_factory.lexical_store(
            infrastructure_key.lexical_store, leases
        ),
        vector_store_connection_id=infrastructure_key.vector_store.connection_id,
        routing_model=(
            await provider_factory.decision_model(providers_key.routing_decision)
            if providers_key.routing_decision is not None
            else None
        ),
    )


async def get_strategy_components(
    resolved: ResolvedProviders,
    infrastructure_key: ResolvedInfrastructureKey | None,
    leases: ClientLeases,
) -> StrategyComponents:
    components = await _strategy_components_for_key(
        resolved.key, infrastructure_key or await get_active_infrastructure_key(), leases
    )
    return replace(components, provenance=resolved.provenance)


@lru_cache
def get_hallucination_detector() -> HallucinationDetector:
    from ragson_sdk.integrations.lettucedetect.hallucination_detector import (  # noqa: PLC0415
        LettuceDetectHallucinationDetector,
    )

    return LettuceDetectHallucinationDetector(
        model_name=get_settings().hallucination_detector_model, tracing=get_tracing()
    )


async def get_answer_judge(decision_key: ResolvedRoleKey | None) -> AnswerJudge | None:
    if decision_key is None:
        return None
    return DecisionAnswerJudge(
        decision_model=await get_provider_factory().decision_model(decision_key),
        tracing=get_tracing(),
    )


async def get_custom_evaluator(decision_key: ResolvedRoleKey | None) -> CustomEvaluator | None:
    if decision_key is None:
        return None
    return DecisionCustomEvaluator(
        decision_model=await get_provider_factory().decision_model(decision_key),
        tracing=get_tracing(),
    )


async def get_default_answer_judge() -> AnswerJudge | None:
    return await get_answer_judge(await get_provider_selection_resolver().resolve_decision(None))


@lru_cache
def get_answer_evaluator_factory() -> AnswerEvaluatorFactory:
    return AnswerEvaluatorFactory(
        settings=get_settings(),
        hallucination_detector=get_hallucination_detector(),
        tracing=get_tracing(),
    )


async def get_answer_evaluator(resolved: ResolvedProviders) -> AnswerEvaluator:
    return get_answer_evaluator_factory().evaluator(
        embedding_model=await get_provider_factory().embedding_model(resolved.key.embedding),
        judge=await get_answer_judge(resolved.key.decision),
    )


async def get_batch_execution(
    resolved: ResolvedProviders,
    infrastructure_key: ResolvedInfrastructureKey,
    vector_store: StoreProvenance,
    leases: ClientLeases,
) -> BatchExecution:
    return BatchExecution(
        strategy_factory=get_strategy_factory(),
        components=await get_strategy_components(resolved, infrastructure_key, leases),
        evaluator=await get_answer_evaluator(resolved),
        tracing=get_tracing(),
        correctness_judge_configured=resolved.key.decision is not None,
        execution_tuning=await get_execution_tuning(),
        vector_store=vector_store,
        custom_evaluator=await get_custom_evaluator(resolved.key.decision),
    )


async def own_run_limit(connection_id: str) -> int | None:
    """A subscription can allow fewer runs at a time than the setting of the server."""
    try:
        connection = await get_provider_connection_service().get_connection(connection_id)
    except UnknownConnectionError:
        return None
    subscription = provider_type_spec(connection.provider_type).subscription
    return subscription.max_concurrent_runs if subscription else None


@lru_cache
def get_embedding_request_gates() -> ConnectionGates:
    """The index builds have their own gates: a local embedding model needs another limit than the
    answers of the experiments."""
    return ConnectionGates(
        runs_per_connection=get_settings().embedding_max_concurrent_requests,
        own_limit_of=own_run_limit,
    )


async def get_ingestion_pipeline(
    embedding_key: ResolvedRoleKey,
    infrastructure_key: ResolvedInfrastructureKey,
    leases: ClientLeases,
) -> IngestionPipeline:
    settings = get_settings()
    embedding_connection = await get_provider_connection_service().get_connection(
        embedding_key.connection_id
    )
    infrastructure_factory = get_infrastructure_factory()
    provider_factory = get_provider_factory()
    embedding_gates = get_embedding_request_gates()
    return IngestionPipeline(
        loader=get_knowledge_base_loader(),
        embedding_model=await provider_factory.embedding_model(embedding_key),
        vector_store=await infrastructure_factory.vector_store(
            infrastructure_key.vector_store, leases
        ),
        graph_store=await infrastructure_factory.graph_store(
            infrastructure_key.graph_store, leases
        ),
        lexical_store=await infrastructure_factory.lexical_store(
            infrastructure_key.lexical_store, leases
        ),
        text_language_of=partial(text_language_of, settings=settings),
        config=IngestionConfig(
            knowledge_bases_directory=settings.knowledge_bases_directory,
            default_chunking=default_chunking_config(
                chunker=settings.default_chunker,
                chunk_size=settings.chunk_size_chars,
                chunk_overlap=settings.chunk_overlap_chars,
            ),
            embedding_provider_type=embedding_connection.provider_type.value,
            embedding_requests_ahead=embedding_gates.runs_per_connection,
            batch_min_chunks=settings.embedding_batch_min_chunks,
            batch_poll_interval_seconds=settings.embedding_batch_poll_interval_seconds,
        ),
        embedding_batch_client=await provider_factory.embedding_batch_client(embedding_key),
        checkpoints=AppDatabaseEmbeddingBatchCheckpoints(open_app_database=open_app_database),
        chunk_context_writer=ChunkContextWriter(
            language_model=get_chunk_context_language_model,
            cache=AppDatabaseChunkContextCache(open_app_database=open_app_database),
            tracing=get_tracing(),
        ),
        parse_variants=get_document_parses(),
        vector_store_connection_id=infrastructure_key.vector_store.connection_id,
        embedding_slot=partial(embedding_gates.hold, [embedding_key.connection_id]),
        tracing=get_tracing(),
    )


async def get_ingestion_clients(leases: ClientLeases) -> IngestionClients:
    embedding_key = await get_provider_selection_resolver().resolve_embedding(None)
    infrastructure_key = await get_active_infrastructure_key()
    return IngestionClients(
        pipeline=await get_ingestion_pipeline(embedding_key, infrastructure_key, leases),
        vector_store=await get_vector_store(leases),
        graph_store=await get_graph_store(leases),
        lexical_store=await get_lexical_store(leases),
    )


def get_experiments_registry(request: Request) -> JobRegistry[Experiment]:
    return request.app.state.experiments


def get_connection_gates(request: Request) -> ConnectionGates:
    return request.app.state.connection_gates


def get_testset_generations_registry(request: Request) -> JobRegistry[TestsetGeneration]:
    return request.app.state.testset_generations


def get_index_build_registry(request: Request) -> IndexBuildRegistry:
    return request.app.state.index_builds


def get_index_build_stop_requested(request: Request) -> asyncio.Event:
    return request.app.state.index_build_stop_requested


def get_openrouter_catalog_cache(request: Request) -> OpenRouterCatalogCache:
    return request.app.state.openrouter_catalog


def get_vercel_ai_gateway_catalog_cache(request: Request) -> VercelAIGatewayCatalogCache:
    return request.app.state.vercel_ai_gateway_catalog


def get_local_model_downloads(request: Request) -> LocalModelDownloadRegistry:
    return request.app.state.local_model_downloads


def get_benchmark_installs(request: Request) -> BenchmarkInstallRegistry:
    return request.app.state.benchmark_installs


def get_benchmark_downloader() -> BenchmarkDownloader:
    return download_benchmark_files


def get_database_copy_tracker(request: Request) -> DatabaseCopyTracker:
    return request.app.state.database_copy


def get_knowledge_base_draft_registry(request: Request) -> KnowledgeBaseDraftRegistry:
    return request.app.state.knowledge_base_drafts


def get_agent_activity_log(request: Request) -> AgentActivityLog:
    return request.app.state.agent_activity


def get_record_names(request: Request) -> RecordNames:
    return request.app.state.record_names


def get_knowledge_base_bootstrap_tracker(request: Request) -> KnowledgeBaseBootstrapTracker:
    return request.app.state.knowledge_base_bootstrap


def get_reindex_lock(request: Request) -> asyncio.Lock:
    return request.app.state.reindex_lock


def get_knowledge_base_reindex(request: Request) -> KnowledgeBaseReindex:
    return partial(
        reindex_knowledge_bases,
        lock=request.app.state.reindex_lock,
        settings=get_settings(),
        ingestion_clients=get_ingestion_clients,
        tables=KnowledgeBaseTables(settings=get_settings(), converter_of=get_document_converter),
        default_indexes=DefaultIndexes(open_app_database=open_app_database),
        vector_store_targets=get_vector_store_targets,
        tracing=request.app.state.tracing,
    )


ProviderT = TypeVar("ProviderT", bound=Callable[..., object])


def overridden_provider[ProviderT: Callable[..., object]](
    app: FastAPI, provider: ProviderT
) -> ProviderT:
    override_provider = app.dependency_overrides.get(provider)
    if override_provider is None:
        return provider
    return override_provider  # type: ignore[return-value]


async def leased_client[ClientT](
    app: FastAPI,
    provider: Callable[[ClientLeases], Awaitable[ClientT]],
    leases: ClientLeases,
) -> ClientT:
    """What a dependency gives outside a request. A test overrides it with a plain function."""
    override = app.dependency_overrides.get(provider)
    if override is None:
        return await provider(leases)
    overridden = override()
    return await overridden if isawaitable(overridden) else overridden


def _vector_store_targets(app: FastAPI, leases: ClientLeases) -> VectorStoreTargets:
    """What the dependency gives outside a request. A test overrides it with a plain function."""
    override = app.dependency_overrides.get(get_vector_store_targets)
    return override() if override is not None else get_vector_store_targets(leases)


def _log_secret_rotation(
    rotation_report: SecretRotationReport, *, rotated_event: str, not_rotated_event: str
) -> None:
    if rotation_report.rotated_connection_ids:
        logger.info(rotated_event, count=len(rotation_report.rotated_connection_ids))
    if rotation_report.failed_connection_ids:
        logger.warning(
            not_rotated_event, connection_ids=list(rotation_report.failed_connection_ids)
        )


async def _test_read_only_connections(app: FastAPI, stop_requested: asyncio.Event) -> None:
    try:
        tested_providers = await probe_read_only_provider_connections(
            connections=overridden_provider(app, get_provider_connection_service)(),
            factory=overridden_provider(app, get_provider_factory)(),
            stop_requested=stop_requested,
        )
        tested_infrastructure = await probe_read_only_infrastructure_connections(
            connections=overridden_provider(app, get_infrastructure_connection_service)(),
            factory=overridden_provider(app, get_infrastructure_factory)(),
            stop_requested=stop_requested,
        )
    except CONNECTION_TEST_ERRORS:
        logger.exception("startup_connection_tests_failed")
        return
    logger.info(
        "startup_connection_tests_finished",
        providers=tested_providers,
        infrastructure=tested_infrastructure,
    )


async def _prepare_providers(app: FastAPI) -> None:
    overridden_provider(app, get_local_model_manager)().adopt_existing_cache()
    connections = overridden_provider(app, get_provider_connection_service)()
    # It listens to deletes, which can come before the first call of a ChatGPT subscription.
    overridden_provider(app, get_chatgpt_sessions)()
    _log_secret_rotation(
        await connections.rotate_secrets(),
        rotated_event="provider_secrets_rotated",
        not_rotated_event="provider_secrets_not_rotated",
    )
    connected_types = {
        connection.provider_type for connection in await connections.list_connections()
    }
    if any(
        provider_adapter_for(connected_type).reads_vercel_ai_gateway_catalog
        for connected_type in connected_types
    ):
        app.state.vercel_ai_gateway_catalog.warm_up()
    for provider_type, catalog in get_subscription_catalogs().items():
        if provider_type in connected_types:
            catalog.warm_up()


async def _start_default_reranker_download(app: FastAPI) -> None:
    try:
        await ensure_default_reranker_downloaded(
            connections=overridden_provider(app, get_provider_connection_service)(),
            manager=overridden_provider(app, get_local_model_manager)(),
            registry=app.state.local_model_downloads,
        )
    except RERANKER_DOWNLOAD_ERRORS:
        logger.exception("default_reranker_download_failed")


async def _prepare_infrastructure(app: FastAPI, settings: Settings) -> None:
    connections = overridden_provider(app, get_infrastructure_connection_service)()
    removed_connection_ids = await connections.remove_retired_connections()
    if removed_connection_ids:
        logger.warning("retired_connections_removed", connection_ids=list(removed_connection_ids))
    _log_secret_rotation(
        await connections.rotate_secrets(),
        rotated_event="infrastructure_secrets_rotated",
        not_rotated_event="infrastructure_secrets_not_rotated",
    )
    if await connections.active_connection_id(InfrastructureKind.GRAPH_STORE) is None:
        logger.info("graph_store_disabled")
    async with ClientLeases() as leases:
        app_database = await leased_client(app, get_app_database, leases)
        await retire_seed_testsets(app_database.testsets, settings.knowledge_bases_directory)
        seeded_testsets = await seed_testsets(
            app_database.testsets, app_database.app_settings, settings.evaluation_testsets_directory
        )
    logger.info("testsets_seeded", count=seeded_testsets)


async def _announce_admin_setup(app: FastAPI, settings: Settings) -> None:
    auth = overridden_provider(app, get_admin_auth_service)()
    if not (await auth.state(None)).setup_required:
        return
    setup_token = await app.state.admin_setup.issue()
    console_origin = settings.trusted_origins[0] if settings.trusted_origins else ""
    sys.stderr.write(setup_banner(setup_link(setup_token, console_origin=console_origin)))
    sys.stderr.flush()
    logger.warning("admin_setup_required", setup_path=SETUP_PATH)


async def _prepare_admin_setup(app: FastAPI, settings: Settings) -> None:
    admin_setup = SetupTokenHolder(token_file=settings.auth_directory / SETUP_TOKEN_FILE_NAME)
    await admin_setup.clear()
    app.state.admin_setup = admin_setup
    try:
        await overridden_provider(app, get_admin_account_store)().prepare()
        await _announce_admin_setup(app, settings)
    except (AdminAccountStoreError, OSError):
        logger.exception("admin_setup_check_failed")


async def _entity_graphs(app: FastAPI, graph_store: GraphStore | None) -> EntityGraphs:
    return EntityGraphs(
        open_app_database=overridden_provider(app, get_app_database_opener)(),
        registry=app.state.entity_graphs,
        graph_store=graph_store,
        graph_store_connection_id=await overridden_provider(app, get_graph_store_connection_id)(),
        tracing=app.state.tracing,
    )


async def _bootstrap(app: FastAPI, settings: Settings, stop_requested: asyncio.Event) -> None:
    tracker: KnowledgeBaseBootstrapTracker = app.state.knowledge_base_bootstrap
    resolver = overridden_provider(app, get_provider_selection_resolver)()
    try:
        default_embedding_key = await resolver.resolve_embedding(None)
    except BOOTSTRAP_SKIPPING_ERRORS as error:
        logger.warning("bootstrap_skipped_no_embedding_provider", reason=str(error))
        tracker.skip()
        return
    async with app.state.reindex_lock, ClientLeases() as leases:
        pipeline = await overridden_provider(app, get_ingestion_pipeline)(
            default_embedding_key,
            await overridden_provider(app, get_active_infrastructure_key)(),
            leases,
        )
        vector_store = await leased_client(app, get_vector_store, leases)
        graph_store = await leased_client(app, get_graph_store, leases)
        lexical_store = await leased_client(app, get_lexical_store, leases)
        migrated_knowledge_base_ids = await migrate_legacy_knowledge_bases(
            settings=settings,
            converter_of=overridden_provider(app, get_document_converter),
            organisers=OrganiserModelResolver(
                resolver=resolver, factory=get_provider_factory(), settings=settings
            ),
            tracing=app.state.tracing,
        )
        targets = _vector_store_targets(app, leases)
        summary = await bootstrap_knowledge_bases(
            settings=settings,
            pipeline=pipeline,
            vector_store=vector_store,
            graph_store=graph_store,
            lexical_store=lexical_store,
            tables=KnowledgeBaseTables(
                settings=settings,
                converter_of=overridden_provider(app, get_document_converter),
            ),
            default_indexes=DefaultIndexes(
                open_app_database=overridden_provider(app, get_app_database_opener)()
            ),
            vector_store_targets=await targets.every_target(),
            entity_graphs=await _entity_graphs(app, graph_store),
            unreachable_vector_store_connection_ids=await targets.unreachable_connection_ids(),
            rebuild_knowledge_base_ids=migrated_knowledge_base_ids,
            stop_requested=stop_requested,
        )
    await run_blocking(BlockingPool.FILES_AND_CPU, app.state.tracing.flush)
    tracker.finish(summary)


async def _run_bootstrap(app: FastAPI, settings: Settings, stop_requested: asyncio.Event) -> None:
    await _start_default_reranker_download(app)
    try:
        await _bootstrap(app, settings, stop_requested)
    except KnowledgeBaseBootstrapStoppedError:
        logger.info("bootstrap_stopped")
    except BACKGROUND_INDEXING_ERRORS:
        logger.exception("bootstrap_failed")
        app.state.knowledge_base_bootstrap.fail()
    finally:
        # An undeclared error ends the task; the tracker must not read "syncing" for ever.
        tracker: KnowledgeBaseBootstrapTracker = app.state.knowledge_base_bootstrap
        if tracker.state == "syncing" and not stop_requested.is_set():
            tracker.fail()


def _index_build_batching(
    app: FastAPI, stop_requested: asyncio.Event, embedding_key: ResolvedRoleKey
) -> IndexBuildBatching:
    return IndexBuildBatching(
        open_app_database=overridden_provider(app, get_app_database_opener)(),
        embedding_connection_id=embedding_key.connection_id,
        stop_requested=stop_requested,
    )


async def _resumed_pipeline(
    app: FastAPI, embedding_key: ResolvedRoleKey, leases: ClientLeases
) -> IngestionPipeline:
    infrastructure_key = await overridden_provider(app, get_active_infrastructure_key)()
    return await overridden_provider(app, get_ingestion_pipeline)(
        embedding_key, infrastructure_key, leases
    )


async def _resumed_target(app: FastAPI, leases: ClientLeases) -> VectorStoreTarget:
    targets = overridden_provider(app, get_vector_store_targets)(leases)
    return await targets.target(None)


async def _resume_index_builds(
    app: FastAPI, settings: Settings, stop_requested: asyncio.Event
) -> None:
    resumption = IndexBuildResumption(
        settings=settings,
        open_app_database=overridden_provider(app, get_app_database_opener)(),
        resolver=overridden_provider(app, get_provider_selection_resolver)(),
        pipeline_for=partial(_resumed_pipeline, app),
        registry=app.state.index_builds,
        tables=KnowledgeBaseTables(
            settings=settings, converter_of=overridden_provider(app, get_document_converter)
        ),
        batching_for=partial(_index_build_batching, app, stop_requested),
        active_vector_store=partial(_resumed_target, app),
    )
    try:
        await resume_index_builds(resumption)
    # The resume is a startup convenience: a broken store or provider must not stop the server.
    except BACKGROUND_INDEXING_ERRORS:
        logger.exception("index_build_resume_failed")


async def _resume_testset_generations(app: FastAPI, settings: Settings) -> None:
    open_app_database = overridden_provider(app, get_app_database_opener)()
    try:
        async with ClientLeases() as leases:
            app_database = await leased_client(app, get_app_database, leases)
            service = TestsetGenerationService(
                registry=app.state.testset_generations,
                resolver=overridden_provider(app, get_provider_selection_resolver)(),
                factory=overridden_provider(app, get_provider_factory)(),
                testsets=TestsetService(
                    store=app_database.testsets,
                    knowledge_bases_directory=settings.knowledge_bases_directory,
                ),
                leases=leases,
                loader=overridden_provider(app, get_knowledge_base_loader)(),
                settings=settings,
                tracing=app.state.tracing,
                open_app_database=open_app_database,
                connection_gates=app.state.connection_gates,
            )
            await resume_testset_generations(service, open_app_database)
    # The resume is a startup convenience: a broken store or provider must not stop the server.
    except BACKGROUND_INDEXING_ERRORS:
        logger.exception("testset_generation_resume_failed")


# Runs before bootstrap, which would otherwise re-embed every index whose lexical copy it misses.
async def _migrate_lexical_collections(app: FastAPI) -> None:
    try:
        async with app.state.reindex_lock, ClientLeases() as leases:
            infrastructure_key = await overridden_provider(app, get_active_infrastructure_key)()
            await migrate_lexical_collections(
                await leased_client(app, get_lexical_store, leases),
                infrastructure_key.vector_store.connection_id,
            )
    except (RagSdkError, InfrastructureError):
        logger.exception("lexical_collection_migration_failed")


# Runs before bootstrap too: the bootstrap deletes each graph whose index it does not find.
async def _migrate_cut_collection_names(app: FastAPI, settings: Settings) -> None:
    knowledge_base_ids = [
        knowledge_base_id
        for knowledge_base_id in available_knowledge_bases(settings.knowledge_bases_directory)
        if has_cut_index_names(knowledge_base_id)
    ]
    if not knowledge_base_ids:
        return
    try:
        async with app.state.reindex_lock, ClientLeases() as leases:
            targets = await _vector_store_targets(app, leases).every_target()
            await migrate_cut_collection_names(
                knowledge_base_ids,
                targets,
                await leased_client(app, get_lexical_store, leases),
            )
            entity_graphs = await _entity_graphs(
                app, await leased_client(app, get_graph_store, leases)
            )
            await entity_graphs.delete_renamed(targets)
    # The next boot tries again, so a store that is down must not stop the server.
    except BACKGROUND_INDEXING_ERRORS:
        logger.exception("cut_collection_name_migration_failed")


async def _run_startup_ingestion(
    app: FastAPI, settings: Settings, stop_requested: asyncio.Event
) -> None:
    await _migrate_lexical_collections(app)
    await _migrate_cut_collection_names(app, settings)
    if settings.bootstrap_on_startup:
        await _run_bootstrap(app, settings, stop_requested)
    if not stop_requested.is_set():
        await _resume_index_builds(app, settings, stop_requested)
    if not stop_requested.is_set():
        await _resume_testset_generations(app, settings)


async def _stop_bootstrap(
    bootstrap_task: asyncio.Task[None], stop_requested: asyncio.Event
) -> None:
    stop_requested.set()
    with suppress(TimeoutError):
        await asyncio.wait_for(
            asyncio.shield(bootstrap_task), BOOTSTRAP_GRACEFUL_STOP_TIMEOUT_SECONDS
        )
    bootstrap_task.cancel()
    with suppress(asyncio.CancelledError):
        await bootstrap_task


def _warm_up(app: FastAPI, settings: Settings) -> None:
    app.state.openrouter_catalog.warm_up()
    app.state.vercel_ai_gateway_catalog.warm_up()
    import_shared_numeric_package()
    if settings.warm_up_on_startup:
        start_heavy_import_warm_up()


def _runs_an_experiment(app: FastAPI) -> bool:
    return app.state.experiments.has_running


def _start_idle_model_release(
    app: FastAPI, settings: Settings, stop_requested: asyncio.Event
) -> asyncio.Task[None] | None:
    if settings.local_model_idle_minutes == 0:
        return None
    return asyncio.create_task(
        release_memory_while_idle(
            idle_seconds=settings.local_model_idle_minutes * SECONDS_PER_MINUTE,
            is_measuring=partial(_runs_an_experiment, app),
            stop_requested=stop_requested,
        )
    )


def _configure_output(settings: Settings) -> None:
    configure_logging(settings.environment)
    if settings.startup_banner:
        write_startup_banner(sys.stderr)


def _set_up_state(app: FastAPI, settings: Settings) -> None:
    app.state.tracing = overridden_provider(app, get_tracing)()
    app.state.experiments = JobRegistry()
    app.state.testset_generations = JobRegistry()
    app.state.index_builds = IndexBuildRegistry()
    app.state.entity_graphs = EntityGraphRegistry()
    app.state.local_model_downloads = LocalModelDownloadRegistry()
    app.state.benchmark_installs = BenchmarkInstallRegistry()
    app.state.reindex_lock = asyncio.Lock()
    app.state.connection_gates = ConnectionGates(
        runs_per_connection=settings.provider_max_concurrent_runs_per_connection,
        own_limit_of=own_run_limit,
    )
    app.state.database_copy = DatabaseCopyTracker()
    app.state.knowledge_base_drafts = KnowledgeBaseDraftRegistry()
    app.state.knowledge_base_bootstrap = KnowledgeBaseBootstrapTracker()
    app.state.agent_activity = AgentActivityLog()
    app.state.record_names = RecordNames()
    # The same caches back model listing and the model id check in role validation.
    app.state.openrouter_catalog = openrouter_catalog_cache()
    app.state.vercel_ai_gateway_catalog = vercel_ai_gateway_catalog_cache()


async def _prepare_storage(app: FastAPI, settings: Settings) -> None:
    try:
        discard_stale_drafts(settings)
    except STALE_DRAFT_CLEANUP_ERRORS:
        logger.exception("stale_draft_cleanup_failed")
    try:
        await overridden_provider(app, get_connection_store)().prepare()
        await _prepare_providers(app)
    except PROVIDER_PREPARATION_ERRORS:
        logger.exception("provider_preparation_failed")
    try:
        await _prepare_infrastructure(app, settings)
    except INFRASTRUCTURE_PREPARATION_ERRORS:
        logger.exception("infrastructure_preparation_failed")
    await overridden_provider(app, get_model_call_settings_service)().reload()
    await _prepare_admin_setup(app, settings)


async def _close_clients(app: FastAPI) -> None:
    await overridden_provider(app, get_infrastructure_factory)().close_all()
    await overridden_provider(app, get_http_client)().aclose()
    await close_litellm_clients()
    shutdown_blocking_pools()
    app.state.tracing.shutdown()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    configure_litellm_runtime(LiteLLMRuntimeConfig())
    settings = overridden_provider(app, get_settings)()
    _configure_output(settings)
    ensure_registries_agree()
    _set_up_state(app, settings)
    await _prepare_storage(app, settings)
    stop_requested = asyncio.Event()
    app.state.index_build_stop_requested = stop_requested
    if settings.bootstrap_on_startup:
        app.state.knowledge_base_bootstrap.start()
    startup_ingestion_task = asyncio.create_task(
        _run_startup_ingestion(app, settings, stop_requested)
    )
    _warm_up(app, settings)
    idle_model_release = _start_idle_model_release(app, settings, stop_requested)
    stop_connection_tests = asyncio.Event()
    startup_connection_tests = (
        asyncio.create_task(_test_read_only_connections(app, stop_connection_tests))
        if settings.test_connections_on_startup
        else None
    )
    yield
    try:
        await _stop_bootstrap(startup_ingestion_task, stop_requested)
        if idle_model_release is not None:
            await idle_model_release
    finally:
        await _stop_jobs_and_close_clients(app, startup_connection_tests, stop_connection_tests)


async def _stop_jobs_and_close_clients(
    app: FastAPI,
    startup_connection_tests: asyncio.Task[None] | None,
    stop_connection_tests: asyncio.Event,
) -> None:
    for builds in (app.state.index_builds, app.state.entity_graphs):
        await builds.wait_for_running(INDEX_BUILD_GRACEFUL_STOP_TIMEOUT_SECONDS)
        await builds.cancel_running()
    if startup_connection_tests is not None:
        stop_connection_tests.set()
        startup_connection_tests.cancel()
        with suppress(asyncio.CancelledError):
            await startup_connection_tests
    # Every job uses the clients, so every job stops before the clients close.
    await app.state.experiments.cancel_running()
    await app.state.testset_generations.cancel_running()
    await app.state.knowledge_base_drafts.cancel_running()
    await app.state.benchmark_installs.cancel_running()
    await _close_clients(app)
