import asyncio
from collections.abc import AsyncIterator, Coroutine, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from dataclasses import dataclass, field, replace
from functools import partial
from pathlib import Path
from typing import override

import pytest
from fastapi import FastAPI

from ragson_sdk.chunking.factory import default_chunking_config
from ragson_sdk.chunking.schemas import ChunkerName
from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from ragson_sdk.ingestion.chunk_contexts import ChunkContextWriter, InMemoryChunkContextCache
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionConfig, IngestionRequest
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.strategies.schemas import RAGQuery, RAGResult, StrategyRequirement
from ragson_sdk.testing.decisions import FakeDecisionModel
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from ragson_sdk.testing.evaluation import FakeAnswerJudge, FakeHallucinationDetector
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.testing.lexical_stores import FakeLexicalStore
from ragson_sdk.testing.reranking import FakeReranker
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.vector_stores.naming import lexical_collection_name_for
from ragson_sdk.vector_stores.schemas import CollectionManifest
from ragson_server.api.auth.dependencies import require_admin
from ragson_server.api.evaluators.dependencies import get_default_custom_evaluator
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.document_parses.service import DocumentParses
from ragson_server.application.entity_graphs.registry import EntityGraphRegistry
from ragson_server.application.entity_graphs.schemas import EntityGraphModels
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.evaluation.factory import AnswerEvaluatorFactory
from ragson_server.application.execution.service import execute_query
from ragson_server.application.execution.tuning import ExecutionTuning
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.schemas import (
    ResolvedInfrastructureKey,
    StoreProvenance,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.application.jobs.schemas import BatchExecution, ExecutionForSelections
from ragson_server.application.knowledge_bases import service
from ragson_server.application.knowledge_bases.service import text_language_of
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.application.providers.generation_settings import GenerationSettingsService
from ragson_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from ragson_server.application.providers.schemas import (
    ResolvedProviders,
    ResolvedProvidersKey,
    ResolvedRoleKey,
)
from ragson_server.application.strategies.factory import StrategyFactory
from ragson_server.application.strategies.optional_agent_tools import build_optional_agent_tools
from ragson_server.application.strategies.schemas import (
    StrategyComponents,
    satisfied_requirements_of,
)
from ragson_server.composition import (
    build_admin_auth_service,
    builtin_infrastructure_connections,
    get_active_infrastructure_key,
    get_admin_account_store,
    get_admin_auth_service,
    get_app_database,
    get_app_database_opener,
    get_connection_store,
    get_document_converter,
    get_document_parser_resolver,
    get_document_parses,
    get_entity_graph_models,
    get_experiment_store,
    get_generation_settings_service,
    get_graph_store,
    get_graph_store_connection_id,
    get_infrastructure_connection_service,
    get_infrastructure_factory,
    get_infrastructure_resolver,
    get_knowledge_base_loader,
    get_lexical_store,
    get_model_call_settings_service,
    get_pdf_pages,
    get_provider_selection_resolver,
    get_settings,
    get_stores_used,
    get_strategy_factory,
    get_tracing,
    get_vector_store_targets,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_server.infrastructure.auth.sqlite.admin_account_store import SQLiteAdminAccountStore
from ragson_server.infrastructure.catalogs.schemas import InfrastructureKind, InfrastructureType
from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.connections.schemas import ConnectionDomain
from ragson_server.infrastructure.connections.sqlite.connection_store import SQLiteConnectionStore

FAKE_EMBEDDING_PROVIDER_TYPE = "openrouter"
TEST_BATCH_POLL_INTERVAL_SECONDS = 0.01
DEMO_KNOWLEDGE_BASE_ID = "demo_kb"
MAXIMUM_FAKE_PASSAGES = 50
# The fake decision model prefers earlier passages, like the fake reranker.
FAKE_PASSAGE_PROBABILITIES = {
    f"passage_{number}": 1 - number / (MAXIMUM_FAKE_PASSAGES + 1)
    for number in range(1, MAXIMUM_FAKE_PASSAGES + 1)
}
DEMO_HYBRID_CONCEPT_PATH = "concepts/hybrid.md"
FAKE_CONNECTION_ID = "builtin:fake"
FAKE_REVISION = "fake-revision"
FAKE_STORES_USED = (
    StoreProvenance(
        kind=InfrastructureKind.LEXICAL_STORE,
        connection_id=FAKE_CONNECTION_ID,
        store_type=InfrastructureType.SQLITE_FTS5,
        display_name="SQLite FTS5 (fake)",
        server_version="3.54.1",
    ),
)
FAKE_VECTOR_STORE_NAME = "Fake vector store"
SECOND_VECTOR_STORE_CONNECTION_ID = "env:qdrant"
SECOND_VECTOR_STORE_NAME = "Qdrant (fake)"
FAKE_INFRASTRUCTURE_KEY = ResolvedInfrastructureKey(
    vector_store=ConnectionKey(connection_id=FAKE_CONNECTION_ID, revision=FAKE_REVISION),
    graph_store=None,
    lexical_store=ConnectionKey(connection_id=FAKE_CONNECTION_ID, revision=FAKE_REVISION),
)


@pytest.fixture(autouse=True, scope="session")
def tracing_disabled():
    with pytest.MonkeyPatch.context() as patch:
        # The model catalog caches are composition singletons built from get_settings().
        patch.setenv("FETCH_LIVE_MODEL_BENCHMARKS", "false")
        patch.setenv("FETCH_VERCEL_AI_GATEWAY_CATALOG", "false")
        get_settings.cache_clear()
        get_tracing.cache_clear()
        yield
    get_settings.cache_clear()
    get_tracing.cache_clear()


@pytest.fixture(autouse=True)
def clean_ingestion_errors():
    service._last_ingestion_errors_by_knowledge_base.clear()
    yield
    service._last_ingestion_errors_by_knowledge_base.clear()


def write_demo_bundle(knowledge_bases_directory: Path) -> None:
    knowledge_bases_directory.mkdir(parents=True, exist_ok=True)
    (knowledge_bases_directory / "concepts").mkdir(exist_ok=True)
    (knowledge_bases_directory / DEMO_HYBRID_CONCEPT_PATH).write_text(
        "---\n"
        "type: concept\n"
        "title: Búsqueda híbrida\n"
        "tags: [retrieval]\n"
        "verified: [{ by: human:bryan, at: 2026-09-01T00:00:00Z }]\n"
        "---\n"
        "# Búsqueda híbrida\n\n"
        "La búsqueda híbrida combina BM25 y embeddings, fusiona con RRF y "
        "enlaza con [reranking](reranking.md) y [BM25](bm25.md).\n",
        encoding="utf-8",
    )
    (knowledge_bases_directory / "concepts" / "bm25.md").write_text(
        "---\ntype: concept\ntitle: BM25\n---\n\n# BM25\n\nRanking léxico Okapi BM25.\n",
        encoding="utf-8",
    )
    (knowledge_bases_directory / "concepts" / "reranking.md").write_text(
        "---\ntype: concept\ntitle: Reranking\n---\n\n# Reranking\n\n"
        "Reordena candidatos tras la [búsqueda híbrida](hybrid.md).\n",
        encoding="utf-8",
    )
    (knowledge_bases_directory / "concepts" / "orphan.md").write_text(
        "---\ntype: concept\ntitle: Huérfano\n---\n\n# Huérfano\n\n"
        "Sin enlaces. Enlaza a [inexistente](inexistente.md).\n",
        encoding="utf-8",
    )


def run_to_completion[ResultT](work: Coroutine[object, object, ResultT]) -> ResultT:
    """Runs a coroutine from sync setup code, also when the test itself is a coroutine."""
    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(asyncio.run, work).result()


async def _connect_and_free(app_database: SqlAppDatabase) -> None:
    await app_database.connect()
    # The pooled connection belongs to the loop of the setup, which ends here.
    await app_database._engine.dispose()  # pyright: ignore[reportPrivateUsage]


# Every app database a test opens, so its teardown closes the pooled aiosqlite connections
# before their event loop ends instead of leaving them to the garbage collector.
_opened_app_databases: list[SqlAppDatabase] = []


def connected_app_database(database_path: Path) -> SqlAppDatabase:
    app_database = SqlAppDatabase.for_sqlite(database_path=database_path)
    run_to_completion(_connect_and_free(app_database))
    _opened_app_databases.append(app_database)
    return app_database


@pytest.fixture(autouse=True)
async def close_app_databases() -> AsyncIterator[None]:
    yield
    while _opened_app_databases:
        await _opened_app_databases.pop().close()


def prepared_connection_store(database_path: Path) -> SQLiteConnectionStore:
    store = SQLiteConnectionStore(database_path=database_path)
    run_to_completion(store.prepare())
    return store


def prepared_admin_account_store(database_path: Path) -> SQLiteAdminAccountStore:
    store = SQLiteAdminAccountStore(database_path=database_path)
    run_to_completion(store.prepare())
    return store


@dataclass
class TestHarness:
    __test__ = False

    settings: Settings
    tracing: TracingRuntime
    language_model: FakeLanguageModel
    judge_language_model: FakeLanguageModel
    embedding_model: EmbeddingModel
    vector_store: FakeVectorStore
    graph_store: FakeGraphStore
    lexical_store: FakeLexicalStore
    answer_judge: FakeAnswerJudge
    app_database: SqlAppDatabase
    connection_store: SQLiteConnectionStore
    infrastructure_connections: InfrastructureConnectionService
    knowledge_base_loader: OKFKnowledgeBaseLoader = field(default_factory=OKFKnowledgeBaseLoader)
    vector_store_connection_id: str = FAKE_CONNECTION_ID
    vector_store_name: str = FAKE_VECTOR_STORE_NAME
    chunk_context_cache: InMemoryChunkContextCache = field(
        default_factory=InMemoryChunkContextCache
    )
    document_parser: DocumentConverter | None = None
    # None: the language model of the harness.
    entity_extraction_model: LanguageModel | None = None
    graph_store_connection_id: str = FAKE_CONNECTION_ID

    def lexical_collection_for(self, vector_collection: str) -> str:
        return lexical_collection_name_for(vector_collection, self.vector_store_connection_id)

    @property
    def vector_store_target(self) -> VectorStoreTarget:
        return replace(
            fake_vector_store_target(self.vector_store),
            connection_id=self.vector_store_connection_id,
            display_name=self.vector_store_name,
            is_active=self.vector_store_connection_id == FAKE_CONNECTION_ID,
        )

    @property
    def default_indexes(self) -> DefaultIndexes:
        return DefaultIndexes(open_app_database=self.open_app_database)

    @property
    def document_parses(self) -> DocumentParses:
        return DocumentParses(
            settings=self.settings,
            parser_of=FakeDocumentParserResolver(self).converter_for,
            pdf_pages=get_pdf_pages(),
        )

    @property
    def knowledge_base_tables(self) -> KnowledgeBaseTables:
        return KnowledgeBaseTables(settings=self.settings, converter_of=get_document_converter)

    @property
    def entity_graph_models(self) -> EntityGraphModels:
        return EntityGraphModels(
            embedding_model_of=self._embedding_model_of_index,
            extraction_language_model=self._entity_extraction_language_model,
        )

    def entity_graphs(self, registry: EntityGraphRegistry | None = None) -> EntityGraphs:
        return EntityGraphs(
            open_app_database=self.open_app_database,
            registry=registry or EntityGraphRegistry(),
            graph_store=self.graph_store,
            graph_store_connection_id=self.graph_store_connection_id,
            tracing=self.tracing,
        )

    async def active_graph_store_id(self) -> str:
        return self.graph_store_connection_id

    async def _embedding_model_of_index(self, _manifest: CollectionManifest) -> EmbeddingModel:
        return self.embedding_model

    async def _entity_extraction_language_model(self) -> LanguageModel:
        return self.entity_extraction_model or self.language_model

    @property
    def components(self) -> StrategyComponents:
        return StrategyComponents(
            language_model=self.language_model,
            judge_language_model=self.judge_language_model,
            enrichment_language_model=self.language_model,
            embedding_model=self.embedding_model,
            reranker=FakeReranker(tracing=self.tracing),
            decision_reranker=DecisionReranker(
                decision_model=FakeDecisionModel(probabilities=FAKE_PASSAGE_PROBABILITIES),
                tracing=self.tracing,
            ),
            evidence_judge_reranker=EvidenceJudgeReranker(
                judge_language_model=self.judge_language_model, tracing=self.tracing
            ),
            vector_store=self.vector_store,
            graph_store=self.graph_store,
            lexical_store=self.lexical_store,
            vector_store_connection_id=self.vector_store_connection_id,
            routing_model=FakeDecisionModel(probabilities=FAKE_PASSAGE_PROBABILITIES),
        )

    @property
    def strategy_factory(self) -> StrategyFactory:
        return StrategyFactory(
            knowledge_base_loader=self.knowledge_base_loader,
            knowledge_bases_directory=self.settings.knowledge_bases_directory,
            optional_agent_tools=build_optional_agent_tools(self.settings, self.tracing),
            tracing=self.tracing,
        )

    @property
    def evaluator(self) -> AnswerEvaluator:
        return AnswerEvaluatorFactory(
            settings=self.settings,
            hallucination_detector=FakeHallucinationDetector(),
            tracing=self.tracing,
        ).evaluator(embedding_model=self.embedding_model, judge=self.answer_judge)

    @property
    def custom_evaluator(self) -> DecisionCustomEvaluator:
        return DecisionCustomEvaluator(
            decision_model=FakeDecisionModel(),
            tracing=self.tracing,
        )

    async def batch_execution(self) -> BatchExecution:
        return BatchExecution(
            strategy_factory=self.strategy_factory,
            components=self.components,
            evaluator=self.evaluator,
            tracing=self.tracing,
            correctness_judge_configured=True,
            execution_tuning=execution_tuning_from_settings(self.settings),
            vector_store=await self.vector_store_target.provenance(),
            custom_evaluator=self.custom_evaluator,
        )

    @property
    def execution_for_selections(self) -> ExecutionForSelections:
        async def execution_for(
            _selections: ProviderSelections, _vector_store_connection_id: str | None
        ) -> BatchExecution:
            return await self.batch_execution()

        return execution_for

    @asynccontextmanager
    async def open_app_database(self) -> AsyncIterator[SqlAppDatabase]:
        yield self.app_database

    async def execute(self, query: RAGQuery) -> RAGResult:
        return await execute_query(
            query,
            strategy=await self.strategy_factory.build(query, self.components),
            provenance=(),
            tracing=self.tracing,
        )

    async def _chunk_context_language_model(self) -> FakeLanguageModel:
        return self.language_model

    def pipeline(
        self,
        embedding_model: EmbeddingModel | None = None,
        *,
        include_graph: bool = True,
        embed_batch_size: int | None = None,
        embedding_batch_client: EmbeddingBatchClient | None = None,
        checkpoints: EmbeddingBatchCheckpoints | None = None,
        batch_min_chunks: int = 1,
    ) -> IngestionPipeline:
        config = IngestionConfig(
            knowledge_bases_directory=self.settings.knowledge_bases_directory,
            default_chunking=default_chunking_config(
                chunker=self.settings.default_chunker,
                chunk_size=self.settings.chunk_size_chars,
                chunk_overlap=self.settings.chunk_overlap_chars,
            ),
            embedding_provider_type=FAKE_EMBEDDING_PROVIDER_TYPE,
            batch_min_chunks=batch_min_chunks,
            batch_poll_interval_seconds=TEST_BATCH_POLL_INTERVAL_SECONDS,
        )
        if embed_batch_size is not None:
            config = config.model_copy(update={"embed_batch_size": embed_batch_size})
        return IngestionPipeline(
            loader=self.knowledge_base_loader,
            embedding_model=embedding_model or self.embedding_model,
            vector_store=self.vector_store,
            graph_store=self.graph_store if include_graph else None,
            lexical_store=self.lexical_store,
            text_language_of=partial(text_language_of, settings=self.settings),
            config=config,
            embedding_batch_client=embedding_batch_client,
            checkpoints=checkpoints,
            chunk_context_writer=ChunkContextWriter(
                language_model=self._chunk_context_language_model, cache=self.chunk_context_cache
            ),
            parse_variants=self.document_parses,
            vector_store_connection_id=self.vector_store_connection_id,
            tracing=self.tracing,
        )


class FakeDocumentParserResolver(DocumentParserResolver):
    """Every parser is connected and reads with the parser of the harness."""

    def __init__(self, harness: TestHarness) -> None:
        self._harness = harness

    @override
    async def converter_for(self, options: IndexOptions) -> DocumentConverter:
        return self._harness.document_parser or get_document_converter()

    @override
    async def resolved_options(self, options: IndexOptions) -> IndexOptions:
        return options

    @override
    async def unavailable_reason(self, parser: DocumentParserName) -> str | None:
        return None


def build_harness(
    knowledge_bases_directory: Path,
    *,
    embedding_model: EmbeddingModel | None = None,
    vector_store: FakeVectorStore | None = None,
    graph_store: FakeGraphStore | None = None,
    language_model: FakeLanguageModel | None = None,
    judge_language_model: FakeLanguageModel | None = None,
    tracing: TracingRuntime | None = None,
    **settings_overrides: object,
) -> TestHarness:
    history_database_path = knowledge_bases_directory.with_name(
        f"{knowledge_bases_directory.name}-history.sqlite3"
    )
    overrides: dict[str, object] = {
        "history_database_path": history_database_path,
        "knowledge_base_uploads_directory": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-uploads"
        ),
        "document_parses_directory": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-document-parses"
        ),
        "index_tables_directory": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-index-tables"
        ),
        "provider_connections_database_path": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-providers.sqlite3"
        ),
        "auth_directory": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-auth"
        ),
        "lexical_store_path": knowledge_bases_directory.with_name(
            f"{knowledge_bases_directory.name}-lexical.sqlite3"
        ),
        "bootstrap_on_startup": False,
        "test_connections_on_startup": False,
        "warm_up_on_startup": False,
        "fetch_live_model_benchmarks": False,
        "fetch_vercel_ai_gateway_catalog": False,
        "default_chunker": ChunkerName.MARKDOWN_HEADINGS,
        **settings_overrides,
    }
    settings = Settings(
        embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
        knowledge_bases_directory=knowledge_bases_directory,
        **overrides,  # pyright: ignore[reportArgumentType]
    )
    runtime = tracing or NoopTracingRuntime()
    connection_store = prepared_connection_store(
        knowledge_bases_directory.with_name(f"{knowledge_bases_directory.name}-control.sqlite3")
    )
    app_database = connected_app_database(settings.history_database_path)
    infrastructure_connections = InfrastructureConnectionService(
        settings=settings,
        store=connection_store,
        cipher=None,
        environment_connections=[],
        builtin_connections=builtin_infrastructure_connections(settings),
    )
    return TestHarness(
        settings=settings,
        tracing=runtime,
        language_model=language_model or FakeLanguageModel(tracing=runtime),
        judge_language_model=judge_language_model
        or FakeLanguageModel(model_name="fake-judge", tracing=runtime),
        embedding_model=embedding_model or FakeEmbeddingModel(tracing=runtime),
        vector_store=vector_store or FakeVectorStore(tracing=runtime),
        graph_store=graph_store or FakeGraphStore(tracing=runtime),
        lexical_store=FakeLexicalStore(tracing=runtime),
        answer_judge=FakeAnswerJudge(),
        app_database=app_database,
        connection_store=connection_store,
        infrastructure_connections=infrastructure_connections,
        knowledge_base_loader=OKFKnowledgeBaseLoader(tracing=runtime),
    )


def build_ingested_harness(tmp_path: Path) -> tuple[TestHarness, IngestionPipeline]:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    run_to_completion(pipeline.ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)))
    return harness, pipeline


def fake_role_key(selection: ProviderSelection | None, default_model: str) -> ResolvedRoleKey:
    return ResolvedRoleKey(
        connection_id=selection.connection_id if selection else FAKE_CONNECTION_ID,
        revision=FAKE_REVISION,
        model=selection.model if selection else default_model,
    )


class FakeProviderSelectionResolver:
    """Resolves selections without touching stored connections or the environment."""

    async def resolve(self, selections: ProviderSelections) -> ResolvedProviders:
        return ResolvedProviders(
            key=ResolvedProvidersKey(
                llm=fake_role_key(selections.llm, "fake-chat"),
                judge_llm=fake_role_key(selections.judge_llm, "fake-judge"),
                enrichment_llm=fake_role_key(selections.enrichment_llm, "fake-chat"),
                embedding=await self.resolve_embedding(selections.embedding),
                rerank=None,
                decision=fake_role_key(selections.decision, "fake-correctness-judge"),
            ),
            provenance=(),
        )

    async def resolve_embedding(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return fake_role_key(selection, FAKE_EMBEDDINGS_MODEL_NAME)

    async def embedding_selection_for(self, model: str, _provider_type: str) -> ProviderSelection:
        return ProviderSelection(connection_id=FAKE_CONNECTION_ID, model=model)

    async def has_default_decision_model(
        self, stage_role: ProviderRole = ProviderRole.DECISION
    ) -> bool:
        return True

    async def has_default_reranker(self) -> bool:
        return await self.has_default_decision_model()

    async def resolve_language_model(self, selection: ProviderSelection | None) -> ResolvedRoleKey:
        return fake_role_key(selection, "fake-chat")

    async def resolve_chunk_context_llm(self) -> ResolvedRoleKey:
        return fake_role_key(None, "fake-chat")

    async def resolve_tool_calling_language_model(
        self, selection: ProviderSelection | None
    ) -> ResolvedRoleKey:
        return await self.resolve_language_model(selection)


def execution_tuning_from_settings(settings: Settings) -> ExecutionTuning:
    return ExecutionTuning(
        request_timeout_seconds=settings.provider_request_timeout_seconds,
        provider_max_attempts=settings.provider_max_attempts,
        max_concurrent_runs=settings.evaluation_max_concurrent_runs,
        random_seed=settings.execution_random_seed,
    )


def fake_vector_store_target(vector_store: FakeVectorStore | None = None) -> VectorStoreTarget:
    return VectorStoreTarget(
        connection_id=FAKE_CONNECTION_ID,
        display_name=FAKE_VECTOR_STORE_NAME,
        infrastructure_type=InfrastructureType.CHROMA,
        is_active=True,
        store=vector_store or FakeVectorStore(),
    )


class FakeVectorStoreTargets:
    """Vector store targets over fake stores; the first target is the active one."""

    def __init__(self, targets: Sequence[VectorStoreTarget]) -> None:
        self._targets = {target.connection_id: target for target in targets}
        self._active_connection_id = targets[0].connection_id

    async def every_target(self) -> list[VectorStoreTarget]:
        return list(self._targets.values())

    async def unreachable_connection_ids(self) -> frozenset[str]:
        return frozenset()

    async def target(self, connection_id: str | None) -> VectorStoreTarget:
        chosen_connection_id = connection_id or self._active_connection_id
        if chosen_connection_id not in self._targets:
            raise UnknownConnectionError(
                connection_id=chosen_connection_id, domain=ConnectionDomain.INFRASTRUCTURE
            )
        return self._targets[chosen_connection_id]

    async def infrastructure_key(self, target: VectorStoreTarget) -> ResolvedInfrastructureKey:
        return replace(
            FAKE_INFRASTRUCTURE_KEY,
            vector_store=ConnectionKey(connection_id=target.connection_id, revision=FAKE_REVISION),
        )


def two_store_targets(
    harness: "TestHarness", second_store: FakeVectorStore
) -> FakeVectorStoreTargets:
    return FakeVectorStoreTargets(
        [
            harness.vector_store_target,
            VectorStoreTarget(
                connection_id=SECOND_VECTOR_STORE_CONNECTION_ID,
                display_name=SECOND_VECTOR_STORE_NAME,
                infrastructure_type=InfrastructureType.QDRANT,
                is_active=False,
                store=second_store,
            ),
        ]
    )


class FakeInfrastructureResolver:
    def __init__(self, *, graph_store_configured: bool = True) -> None:
        self._graph_store_configured = graph_store_configured

    async def satisfied_strategy_requirements(
        self, *, has_default_reranker: bool
    ) -> frozenset[StrategyRequirement]:
        return satisfied_requirements_of(
            has_reranker=has_default_reranker, has_graph_store=self._graph_store_configured
        )


async def active_fake_infrastructure_key() -> ResolvedInfrastructureKey:
    return FAKE_INFRASTRUCTURE_KEY


def install_app_overrides(
    app: FastAPI, harness: TestHarness, *, graph_store_configured: bool = True
) -> None:
    infrastructure_factory = InfrastructureFactory(
        connections=harness.infrastructure_connections, tracing=harness.tracing
    )
    admin_account_store = prepared_admin_account_store(
        harness.settings.provider_connections_database_path
    )
    admin_auth_service = build_admin_auth_service(harness.settings, admin_account_store)
    generation_settings = GenerationSettingsService(open_app_database=harness.open_app_database)
    model_call_settings = ModelCallSettingsService(
        open_app_database=harness.open_app_database,
        default_attempts_per_call=harness.settings.provider_max_attempts,
    )
    app.dependency_overrides[get_connection_store] = lambda: harness.connection_store
    app.dependency_overrides[get_admin_account_store] = lambda: admin_account_store
    app.dependency_overrides[get_app_database_opener] = lambda: harness.open_app_database
    app.dependency_overrides[get_admin_auth_service] = lambda: admin_auth_service
    app.dependency_overrides[get_model_call_settings_service] = lambda: model_call_settings
    app.dependency_overrides[get_generation_settings_service] = lambda: generation_settings
    app.dependency_overrides[require_admin] = lambda: None
    app.dependency_overrides[get_app_database] = lambda: harness.app_database
    app.dependency_overrides[get_experiment_store] = lambda: harness.app_database.experiments
    app.dependency_overrides[get_active_infrastructure_key] = active_fake_infrastructure_key
    app.dependency_overrides[get_provider_selection_resolver] = FakeProviderSelectionResolver
    app.dependency_overrides[get_default_custom_evaluator] = lambda: harness.custom_evaluator
    app.dependency_overrides[get_document_parser_resolver] = lambda: FakeDocumentParserResolver(
        harness
    )
    app.dependency_overrides[get_graph_store] = lambda: harness.graph_store
    app.dependency_overrides[get_entity_graph_models] = lambda: harness.entity_graph_models
    app.dependency_overrides[get_graph_store_connection_id] = harness.active_graph_store_id
    app.dependency_overrides[get_document_parses] = lambda: harness.document_parses
    app.dependency_overrides[get_strategy_factory] = lambda: harness.strategy_factory
    app.dependency_overrides[get_knowledge_base_loader] = lambda: harness.knowledge_base_loader
    app.dependency_overrides[get_lexical_store] = lambda: harness.lexical_store
    app.dependency_overrides[get_stores_used] = lambda: FAKE_STORES_USED
    app.dependency_overrides[get_infrastructure_connection_service] = lambda: (
        harness.infrastructure_connections
    )
    app.dependency_overrides[get_infrastructure_factory] = lambda: infrastructure_factory
    app.dependency_overrides[get_vector_store_targets] = lambda: FakeVectorStoreTargets(
        [harness.vector_store_target]
    )
    app.dependency_overrides[get_infrastructure_resolver] = lambda: FakeInfrastructureResolver(
        graph_store_configured=graph_store_configured
    )
