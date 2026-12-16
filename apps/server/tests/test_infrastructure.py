import asyncio
import json
import time
from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, override
from unittest.mock import AsyncMock

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import SecretStr

from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.integrations.pgvector.database_url import psycopg_url
from ragson_sdk.strategies.agent_tools.follow_links import FOLLOW_LINKS_TOOL_NAME
from ragson_sdk.strategies.agent_tools.read_concept import READ_CONCEPT_TOOL_NAME
from ragson_sdk.strategies.agent_tools.search import SEARCH_TOOL_NAME
from ragson_sdk.strategies.catalog import strategy_catalog
from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.schemas import KnowledgeGraphParameters, RAGQuery, StrategyRequirement
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.infrastructure import connection_testing as connection_testing_module
from ragson_server.application.infrastructure import factory as factory_module
from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.application.infrastructure.connection_testing import (
    probe_read_only_infrastructure_connections,
    run_and_store_infrastructure_connection_test,
    run_infrastructure_connection_test,
)
from ragson_server.application.infrastructure.errors import (
    ActiveInfrastructureConnectionError,
    DatabaseCopyInProgressError,
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    InfrastructureVersionNotSupportedError,
)
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.registry import DatabaseCopyTracker
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.infrastructure.schemas import (
    ActiveConnectionChange,
    AppDataCopyCounts,
    CreateInfrastructureConnectionRequest,
    UpdateInfrastructureConnectionRequest,
)
from ragson_server.application.infrastructure.service import (
    SQLITE_CONNECTION_ID,
    SQLITE_FTS5_CONNECTION_ID,
    InfrastructureConnectionService,
)
from ragson_server.application.infrastructure.switching import plan_infrastructure_side_effects
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.strategies.availability import ensure_strategy_available
from ragson_server.application.strategies.schemas import (
    REQUIREMENTS_GUARANTEED_BY_PROVIDERS,
)
from ragson_server.application.strategies.unavailable_reasons import (
    REQUIREMENT_UNAVAILABLE_REASONS,
)
from ragson_server.application.testsets.service import (
    retire_seed_testsets,
    seed_testsets,
    testset_from_file,
)
from ragson_server.composition import (
    builtin_infrastructure_connections,
    get_graph_store,
    get_infrastructure_resolver,
    get_settings,
    get_tracing,
    get_vector_store,
)
from ragson_server.infrastructure.app_database.schemas import (
    ExperimentSummary,
    StoredExperiment,
    TestsetSummaryQuery,
)
from ragson_server.infrastructure.catalogs.infrastructure_catalog import INFRASTRUCTURE_CATALOG
from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureCredentials,
    InfrastructureKind,
    InfrastructureType,
)
from ragson_server.infrastructure.connections.environment_connections import (
    discover_environment_connections,
)
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    ReadOnlyConnectionError,
    SecretDecryptionError,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionDefault,
    ConnectionDomain,
    ConnectionSource,
    ConnectionState,
    DiscoveredConnection,
    StoredConnection,
)
from ragson_server.infrastructure.connections.secret_cipher import SecretCipher
from ragson_server.infrastructure.connections.versions import is_older_than, parse_version
from ragson_server.infrastructure.testsets.testset_files import read_testset_files
from ragson_server.main import create_app
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_harness,
    connected_app_database,
    install_app_overrides,
    prepared_connection_store,
    write_demo_bundle,
)

ADMIN_TOKEN = "test-admin-token"
ADMIN_HEADERS = {"Authorization": f"Bearer {ADMIN_TOKEN}"}
NEO4J_ENVIRONMENT = {"NEO4J_URI": "bolt://graph:7687", "NEO4J_PASSWORD": "graph-password-123"}
INFRASTRUCTURE_TYPE_SPECS = {
    infrastructure_type.value: spec for infrastructure_type, spec in INFRASTRUCTURE_CATALOG.items()
}
SUPPORTED_QDRANT_VERSION = "1.19.0"


def discover(environment: Mapping[str, str]) -> tuple[DiscoveredConnection, ...]:
    return discover_environment_connections(
        catalog=INFRASTRUCTURE_TYPE_SPECS, environment=environment
    )


def make_service(
    tmp_path: Path,
    *,
    environment: Mapping[str, str] | None = None,
    settings_overrides: dict[str, Any] | None = None,
    cipher: SecretCipher | None = None,
) -> InfrastructureConnectionService:
    settings = build_harness(tmp_path / "kbs", **(settings_overrides or {})).settings
    return InfrastructureConnectionService(
        settings=settings,
        store=prepared_connection_store(tmp_path / "control.sqlite3"),
        cipher=cipher,
        environment_connections=discover(environment or {}),
        builtin_connections=builtin_infrastructure_connections(settings),
    )


def make_factory(service: InfrastructureConnectionService) -> InfrastructureFactory:
    return InfrastructureFactory(connections=service, tracing=NoopTracingRuntime())


async def key_of(service: InfrastructureConnectionService, connection_id: str) -> ConnectionKey:
    return ConnectionKey(
        connection_id=connection_id, revision=await service.revision_of(connection_id)
    )


def sqlite_environment_connection(tmp_path: Path, name: str) -> DiscoveredConnection:
    return DiscoveredConnection(
        connection_id=f"env:{name}",
        connection_type=InfrastructureType.SQLITE.value,
        display_name=name,
        source=ConnectionSource.ENVIRONMENT,
        settings={"path": str(tmp_path / f"{name}.sqlite3")},
    )


class VersionedVectorStore(FakeVectorStore):
    def __init__(self, reported_version: str) -> None:
        super().__init__()
        self.reported_version = reported_version
        self.closed = False

    @override
    async def _server_version(self) -> str | None:
        return self.reported_version

    @override
    async def _close(self) -> None:
        self.closed = True


class RecordingVectorStoreBuilder:
    def __init__(self, reported_version: str = SUPPORTED_QDRANT_VERSION) -> None:
        self.built_clients: list[VersionedVectorStore] = []
        self.reported_version = reported_version

    def __call__(
        self, credentials: InfrastructureCredentials, tracing: TracingRuntime | None
    ) -> VersionedVectorStore:
        self.built_clients.append(VersionedVectorStore(self.reported_version))
        return self.built_clients[-1]


def install_vector_store_builder(
    monkeypatch: pytest.MonkeyPatch, builder: Callable[..., VersionedVectorStore]
) -> None:
    monkeypatch.setattr(factory_module, "_build_vector_store", builder)


def test_environment_discovery_needs_every_activation_variable_and_hides_secrets():
    assert discover({"NEO4J_URI": "bolt://graph:7687"}) == ()
    (neo4j,) = discover(NEO4J_ENVIRONMENT)

    assert neo4j.connection_id == "env:neo4j"
    assert neo4j.connection_type == InfrastructureType.NEO4J.value
    assert neo4j.settings == {"uri": "bolt://graph:7687"}
    assert neo4j.secret_values["password"].get_secret_value() == NEO4J_ENVIRONMENT["NEO4J_PASSWORD"]
    assert NEO4J_ENVIRONMENT["NEO4J_PASSWORD"] not in json.dumps(neo4j.secret_hints)
    assert NEO4J_ENVIRONMENT["NEO4J_PASSWORD"] not in repr(neo4j)


def test_memgraph_activates_from_its_uri_alone():
    (memgraph,) = discover({"MEMGRAPH_URI": "bolt://memgraph:7687"})

    assert memgraph.connection_id == "env:memgraph"
    assert memgraph.connection_type == InfrastructureType.MEMGRAPH.value
    assert memgraph.settings == {"uri": "bolt://memgraph:7687"}


async def test_defaults_fall_back_to_builtins_and_vector_and_graph_stay_disabled(tmp_path):
    service = make_service(tmp_path)

    defaults = await service.defaults_view()

    assert defaults.active == {
        InfrastructureKind.VECTOR_STORE: None,
        InfrastructureKind.DATABASE: SQLITE_CONNECTION_ID,
        InfrastructureKind.GRAPH_STORE: None,
        InfrastructureKind.LEXICAL_STORE: SQLITE_FTS5_CONNECTION_ID,
    }
    assert defaults.sources[InfrastructureKind.VECTOR_STORE] == "none"
    assert defaults.sources[InfrastructureKind.GRAPH_STORE] == "none"
    assert defaults.sources[InfrastructureKind.LEXICAL_STORE] == "fallback"
    resolver = InfrastructureResolver(connections=service)
    assert (
        await resolver.satisfied_strategy_requirements(has_default_reranker=False)
        == REQUIREMENTS_GUARANTEED_BY_PROVIDERS
    )
    assert await resolver.satisfied_strategy_requirements(has_default_reranker=True) == (
        REQUIREMENTS_GUARANTEED_BY_PROVIDERS | {StrategyRequirement.RERANKER}
    )


async def test_single_environment_connection_becomes_the_fallback(tmp_path):
    service = make_service(
        tmp_path, environment={**NEO4J_ENVIRONMENT, "QDRANT_URL": "http://qdrant:6333"}
    )

    assert (
        await service.kind_default(InfrastructureKind.VECTOR_STORE)
    ).connection_id == "env:qdrant"
    assert (await service.kind_default(InfrastructureKind.GRAPH_STORE)).connection_id == "env:neo4j"


async def test_a_lone_chroma_server_becomes_the_vector_store_fallback(tmp_path):
    service = make_service(tmp_path, environment={"CHROMA_HOST": "chroma"})

    assert (
        await service.kind_default(InfrastructureKind.VECTOR_STORE)
    ).connection_id == "env:chroma"


async def test_ui_default_beats_environment_setting_and_broken_default_falls_back(tmp_path):
    service = make_service(
        tmp_path,
        environment={"QDRANT_URL": "http://qdrant:6333", "CHROMA_HOST": "chroma"},
        settings_overrides={"vector_store_connection_id": "env:chroma"},
    )
    assert (await service.kind_default(InfrastructureKind.VECTOR_STORE)).source == "environment"

    await service.update_defaults({InfrastructureKind.VECTOR_STORE: "env:qdrant"})
    assert (await service.kind_default(InfrastructureKind.VECTOR_STORE)).source == "user"

    await service._store.save_default(
        service.domain,
        ConnectionDefault(slot=InfrastructureKind.VECTOR_STORE.value, connection_id="usr_vanished"),
    )
    vector_default = await service.kind_default(InfrastructureKind.VECTOR_STORE)
    assert (vector_default.connection_id, vector_default.source) == (
        "env:chroma",
        "environment",
    )


async def test_first_graph_connection_is_activated_and_cannot_be_deleted_while_active(tmp_path):
    service = make_service(tmp_path, cipher=SecretCipher([Fernet.generate_key()]))

    created = await service.create_connection(
        CreateInfrastructureConnectionRequest(
            infrastructure_type=InfrastructureType.NEO4J,
            display_name="Graph",
            settings={"uri": "bolt://graph:7687"},
            secrets={"password": SecretStr("graph-password-123")},
        ).draft
    )

    assert created.active is True
    assert (await service.get_credentials(created.connection_id)).value(
        "password"
    ) == "graph-password-123"
    with pytest.raises(ActiveInfrastructureConnectionError):
        await service.delete_connection(created.connection_id)
    with pytest.raises(InfrastructureKindMismatchError):
        await service.update_defaults({InfrastructureKind.VECTOR_STORE: created.connection_id})
    with pytest.raises(ReadOnlyConnectionError):
        await service.delete_connection(SQLITE_CONNECTION_ID)


async def test_builtin_only_types_and_bad_settings_are_rejected(tmp_path):
    service = make_service(tmp_path)

    with pytest.raises(InvalidConnectionConfigurationError):
        await service.create_connection(
            CreateInfrastructureConnectionRequest(
                infrastructure_type=InfrastructureType.SQLITE,
                display_name="Other",
                settings={"path": "./x.sqlite3"},
            ).draft
        )
    with pytest.raises(InvalidConnectionConfigurationError, match="whole number"):
        await service.create_connection(
            CreateInfrastructureConnectionRequest(
                infrastructure_type=InfrastructureType.CHROMA,
                display_name="Chroma",
                settings={"host": "chroma", "port": "eighty"},
            ).draft
        )


async def test_factory_caches_by_revision_and_retires_edited_clients(tmp_path, monkeypatch):
    client_builder = RecordingVectorStoreBuilder()
    built_clients = client_builder.built_clients
    install_vector_store_builder(monkeypatch, client_builder)
    service = make_service(tmp_path)
    created = await service.create_connection(
        CreateInfrastructureConnectionRequest(
            infrastructure_type=InfrastructureType.QDRANT,
            display_name="Qdrant",
            settings={"url": "http://qdrant:6333"},
        ).draft
    )
    factory = make_factory(service)
    leases = ClientLeases()
    first_key = await key_of(service, created.connection_id)

    assert await factory.vector_store(first_key, leases) is await factory.vector_store(
        first_key, leases
    )
    await service.update_connection(
        created.connection_id, UpdateInfrastructureConnectionRequest(display_name="Renamed").patch
    )
    second_key = await key_of(service, created.connection_id)
    assert await factory.vector_store(second_key, leases) is not built_clients[0]
    assert built_clients[0].closed is False
    await leases.release_all()
    assert built_clients[0].closed is True

    await factory.close_all()

    assert all(client.closed for client in built_clients)


class OverlapDetectingBuilder:
    """Fails like a real store does when two connects create its catalog at the same time."""

    def __init__(self) -> None:
        self._building = 0
        self.overlapped = False

    def __call__(
        self, credentials: InfrastructureCredentials, tracing: TracingRuntime | None
    ) -> VersionedVectorStore:
        self._building += 1
        self.overlapped = self.overlapped or self._building > 1
        time.sleep(0.05)
        self._building -= 1
        return VersionedVectorStore(SUPPORTED_QDRANT_VERSION)


async def test_concurrent_connects_to_one_connection_run_one_at_a_time(tmp_path, monkeypatch):
    builder = OverlapDetectingBuilder()
    install_vector_store_builder(monkeypatch, builder)
    service = make_service(tmp_path)
    created = await service.create_connection(
        CreateInfrastructureConnectionRequest(
            infrastructure_type=InfrastructureType.QDRANT,
            display_name="Qdrant",
            settings={"url": "http://qdrant:6333"},
        ).draft
    )
    factory = make_factory(service)
    credentials = await service.get_credentials(created.connection_id)

    clients = await asyncio.gather(*(factory.build_client(credentials) for _ in range(4)))

    assert len(clients) == 4
    assert builder.overlapped is False


def stored_experiment(experiment_id: str) -> StoredExperiment:
    summary = ExperimentSummary(
        experiment_id=experiment_id,
        name="Baseline",
        testset_id="noctule_corp",
        testset_name="Noctule Corp benchmark",
        knowledge_base_id="noctule_corp",
        strategies=("simple",),
        status="completed",
        created_at=datetime.now(UTC),
    )
    return StoredExperiment(summary=summary, payload_json="{}")


async def test_seed_imports_missing_testsets_and_copy_is_idempotent(tmp_path):
    source = connected_app_database(tmp_path / "source.sqlite3")
    target = connected_app_database(tmp_path / "target.sqlite3")
    shipped_directory = build_harness(tmp_path / "kbs").settings.evaluation_testsets_directory
    await source.experiments.save(stored_experiment("compared"))

    assert await seed_testsets(source.testsets, source.app_settings, shipped_directory) == len(
        read_testset_files(shipped_directory)
    )
    assert await seed_testsets(source.testsets, source.app_settings, shipped_directory) == 0
    first_copy = await copy_app_data(source, target)

    assert first_copy == await copy_app_data(source, target)
    assert first_copy == AppDataCopyCounts(
        testsets_copied=len(read_testset_files(shipped_directory)),
        experiments_copied=1,
    )
    assert await target.experiments.get("compared") == await source.experiments.get("compared")
    assert await target.testsets.list_summaries(
        TestsetSummaryQuery()
    ) == await source.testsets.list_summaries(TestsetSummaryQuery())


def test_copy_tracker_rejects_a_second_copy_while_running():
    tracker = DatabaseCopyTracker()
    tracker.start("builtin:sqlite", "env:postgres")

    with pytest.raises(DatabaseCopyInProgressError):
        tracker.start("builtin:sqlite", "env:postgres")
    tracker.finish(AppDataCopyCounts(testsets_copied=1, experiments_copied=2))
    latest = tracker.latest()

    assert latest is not None
    assert latest.state == "succeeded"
    assert latest.testsets_copied == 1
    assert latest.experiments_copied == 2


def test_postgres_urls_use_the_psycopg_driver():
    assert psycopg_url("postgres://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert psycopg_url("postgresql+psycopg://u:p@h/db") == "postgresql+psycopg://u:p@h/db"


async def test_graph_strategies_are_unavailable_without_a_graph(tmp_path):
    harness = build_harness(tmp_path)
    catalogs = {
        catalog.strategy: catalog
        for catalog in strategy_catalog(
            satisfied_requirements=REQUIREMENTS_GUARANTEED_BY_PROVIDERS,
            requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
        )
    }
    graphless_components = replace(harness.components, graph_store=None)
    agentic_query = RAGQuery(
        query="q", strategy="agentic", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,)
    )
    await (await harness.strategy_factory.build(agentic_query, graphless_components)).execute(
        agentic_query
    )
    offered_tool_names = {spec.name for spec in harness.language_model.requests[-1].tools}

    assert catalogs["knowledge_graph"].available is False
    assert catalogs["knowledge_graph"].unavailable_reason
    assert catalogs["agentic"].available is True
    assert catalogs["hybrid_bm25_rerank"].available is False
    assert (
        catalogs["hybrid_bm25_rerank"].unavailable_reason
        == (REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.RERANKER])
    )
    assert catalogs["evidence_judge"].available is True
    with pytest.raises(StrategyUnavailableError):
        ensure_strategy_available(
            "knowledge_graph", KnowledgeGraphParameters(), graphless_components
        )
    with pytest.raises(StrategyUnavailableError):
        await harness.strategy_factory.build(
            RAGQuery(
                query="q", strategy="knowledge_graph", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,)
            ),
            graphless_components,
        )
    assert offered_tool_names == {SEARCH_TOOL_NAME, READ_CONCEPT_TOOL_NAME}
    assert FOLLOW_LINKS_TOOL_NAME not in offered_tool_names


async def test_ingestion_and_bootstrap_work_without_a_graph(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline(include_graph=False)

    report = await pipeline.ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, rebuild=True)
    )
    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        None,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert report.chunks_upserted > 0
    assert (report.edges_created, report.concepts_deleted_from_graph) == (0, 0)
    assert summary.ingested == (DEMO_KNOWLEDGE_BASE_ID,)
    assert summary.pruned_graph_knowledge_bases == ()


def make_infrastructure_client(
    tmp_path: Path, harness: TestHarness, environment_connections: list[DiscoveredConnection]
) -> TestClient:
    harness.infrastructure_connections = InfrastructureConnectionService(
        settings=harness.settings,
        store=prepared_connection_store(tmp_path / "control.sqlite3"),
        cipher=None,
        environment_connections=environment_connections,
        builtin_connections=builtin_infrastructure_connections(harness.settings),
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: harness.settings
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    app.dependency_overrides[get_vector_store] = lambda: harness.vector_store
    install_app_overrides(app, harness)
    app.dependency_overrides[get_graph_store] = lambda: None
    app.dependency_overrides[get_infrastructure_resolver] = lambda: InfrastructureResolver(
        connections=harness.infrastructure_connections
    )
    return TestClient(app)


def test_health_treats_a_missing_graph_as_disabled(tmp_path):
    harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
    with make_infrastructure_client(tmp_path, harness, []) as client:
        health = client.get("/health").json()
        knowledge_graph = next(
            catalog
            for catalog in client.get("/rag/strategies/parameters").json()
            if catalog["strategy"] == "knowledge_graph"
        )

    assert health == {
        "status": "ok",
        "vector_store": True,
        "database": True,
        "graph_store": None,
        "lexical_store": True,
        "knowledge_bases": "skipped",
    }
    assert knowledge_graph["available"] is False


async def test_switching_the_database_copies_its_data_when_asked(tmp_path):
    harness = build_harness(
        tmp_path / "kbs", admin_api_token=ADMIN_TOKEN, database_connection_id=SQLITE_CONNECTION_ID
    )
    target = sqlite_environment_connection(tmp_path, "target")
    await harness.app_database.experiments.save(stored_experiment("copied"))
    with make_infrastructure_client(tmp_path, harness, [target]) as client:
        change = client.put(
            "/infrastructure/defaults",
            headers=ADMIN_HEADERS,
            json={"active": {"database": "env:target"}, "copy_database_data": True},
        )
        copy_status = client.get("/infrastructure/database-copy").json()
        deleting_builtin = client.delete(
            f"/infrastructure/connections/{SQLITE_CONNECTION_ID}", headers=ADMIN_HEADERS
        )

    assert change.status_code == 200, change.text
    assert change.json()["database_copy_started"] is True
    assert change.json()["defaults"]["active"]["database"] == "env:target"
    assert copy_status["state"] == "succeeded", copy_status
    assert copy_status["experiments_copied"] == 1
    copied_database = connected_app_database(tmp_path / "target.sqlite3")
    assert (await copied_database.experiments.get("copied")).summary.name == "Baseline"
    assert await copied_database.testsets.list_summaries(TestsetSummaryQuery())
    assert deleting_builtin.status_code == 409


async def create_qdrant_connection(service: InfrastructureConnectionService, name: str) -> str:
    return (
        await service.create_connection(
            CreateInfrastructureConnectionRequest(
                infrastructure_type=InfrastructureType.QDRANT,
                display_name=name,
                settings={"url": f"http://{name}:6333"},
            ).draft
        )
    ).connection_id


async def test_batch_delete_removes_every_infrastructure_connection(tmp_path):
    harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
    with make_infrastructure_client(tmp_path, harness, []) as client:
        # Without a vector store, the first one created becomes active and cannot be deleted.
        await create_qdrant_connection(harness.infrastructure_connections, "active")
        connection_ids = [
            await create_qdrant_connection(harness.infrastructure_connections, "first"),
            await create_qdrant_connection(harness.infrastructure_connections, "second"),
        ]
        response = client.post(
            "/infrastructure/connections/batch-delete",
            headers=ADMIN_HEADERS,
            json={"connection_ids": connection_ids},
        )
        remaining = client.get("/infrastructure/connections").json()

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": connection_ids, "failures": []}
    assert not {connection["connection_id"] for connection in remaining} & set(connection_ids)


async def test_batch_delete_refuses_active_built_in_and_unknown_connections(tmp_path):
    harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
    with make_infrastructure_client(tmp_path, harness, []) as client:
        connections = harness.infrastructure_connections
        active_id = await create_qdrant_connection(connections, "active")
        idle_id = await create_qdrant_connection(connections, "idle")
        await connections.update_defaults({InfrastructureKind.VECTOR_STORE: active_id})
        requested_ids = [active_id, SQLITE_CONNECTION_ID, "usr_missing", idle_id]
        single_failures = {
            connection_id: client.delete(
                f"/infrastructure/connections/{connection_id}", headers=ADMIN_HEADERS
            )
            for connection_id in requested_ids[:3]
        }
        response = client.post(
            "/infrastructure/connections/batch-delete",
            headers=ADMIN_HEADERS,
            json={"connection_ids": requested_ids},
        )

    assert response.status_code == 200, response.text
    assert [single.status_code for single in single_failures.values()] == [409, 409, 404]
    assert response.json() == {
        "deleted": [idle_id],
        "failures": [
            {"id": connection_id, "detail": single.json()["detail"]}
            for connection_id, single in single_failures.items()
        ],
    }


def test_batch_delete_rejects_an_empty_infrastructure_list(tmp_path):
    harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
    with make_infrastructure_client(tmp_path, harness, []) as client:
        empty = client.post(
            "/infrastructure/connections/batch-delete",
            headers=ADMIN_HEADERS,
            json={"connection_ids": []},
        )

    assert empty.status_code == 422


def test_activating_a_graph_reindexes_but_disabling_it_does_not():
    activation = ActiveConnectionChange(
        kind=InfrastructureKind.GRAPH_STORE,
        previous_connection_id=None,
        current_connection_id="env:neo4j",
    )
    disabling = ActiveConnectionChange(
        kind=InfrastructureKind.GRAPH_STORE,
        previous_connection_id="env:neo4j",
        current_connection_id=None,
    )

    assert plan_infrastructure_side_effects([activation]).reindexes_knowledge_bases is True
    assert plan_infrastructure_side_effects([disabling]).reindexes_knowledge_bases is False


def test_switching_the_lexical_store_reindexes():
    switch = ActiveConnectionChange(
        kind=InfrastructureKind.LEXICAL_STORE,
        previous_connection_id=SQLITE_FTS5_CONNECTION_ID,
        current_connection_id="usr_lexical",
    )

    assert plan_infrastructure_side_effects([switch]).reindexes_knowledge_bases is True


def test_switching_the_vector_store_keeps_every_index_where_it_is():
    switch = ActiveConnectionChange(
        kind=InfrastructureKind.VECTOR_STORE,
        previous_connection_id="env:chroma",
        current_connection_id="env:qdrant",
    )

    assert plan_infrastructure_side_effects([switch]).reindexes_knowledge_bases is False


async def test_seed_keeps_user_edits_and_skips_invalid_files(tmp_path):
    app_database = connected_app_database(tmp_path / "rag.sqlite3")
    testsets = app_database.testsets
    shipped_directory = build_harness(tmp_path / "kbs").settings.evaluation_testsets_directory
    (shipped,) = read_testset_files(shipped_directory)
    testsets_directory = tmp_path / "testsets"
    testsets_directory.mkdir()
    (testsets_directory / "broken.json").write_text("{not json", encoding="utf-8")
    (testsets_directory / "shipped.json").write_text(shipped.model_dump_json(), encoding="utf-8")
    without_id = shipped.model_copy(update={"testset_id": None, "name": "No id"})
    (testsets_directory / "without_id.json").write_text(
        without_id.model_dump_json(), encoding="utf-8"
    )

    assert await seed_testsets(testsets, app_database.app_settings, testsets_directory) == 1
    assert shipped.testset_id is not None
    seeded = await testsets.get(shipped.testset_id)
    assert seeded.source == "seed"
    assert len(seeded.cases) == len(shipped.cases)
    await testsets.save(seeded.model_copy(update={"name": "Renamed by the user", "cases": ()}))

    assert await seed_testsets(testsets, app_database.app_settings, testsets_directory) == 0
    assert (await testsets.get(shipped.testset_id)).name == "Renamed by the user"
    assert (await testsets.get(shipped.testset_id)).cases == ()


async def test_a_deleted_seed_testset_stays_deleted(tmp_path):
    app_database = connected_app_database(tmp_path / "rag.sqlite3")
    shipped_directory = build_harness(tmp_path / "kbs").settings.evaluation_testsets_directory
    (shipped,) = read_testset_files(shipped_directory)
    assert shipped.testset_id is not None

    await seed_testsets(app_database.testsets, app_database.app_settings, shipped_directory)
    await app_database.testsets.delete(shipped.testset_id)
    reseeded = await seed_testsets(
        app_database.testsets, app_database.app_settings, shipped_directory
    )

    assert reseeded == 0
    assert await app_database.testsets.contains(shipped.testset_id) is False


def test_versions_compare_numerically_whatever_the_vendor_format():
    assert parse_version("Neo4j/5.26.0") == (5, 26, 0)
    assert parse_version("14.10 (Debian 14.10-1.pgdg120+1)") == (14, 10)
    assert parse_version("unknown") is None
    assert is_older_than((9, 6, 24), (10,)) is True
    assert is_older_than((1, 18), (1, 18, 0)) is False
    assert is_older_than((1, 9), (1, 18)) is True


def test_every_versioned_type_declares_a_minimum():
    unversioned_types = {
        spec.infrastructure_type
        for spec in INFRASTRUCTURE_CATALOG.values()
        if spec.minimum_server_version is None
    }

    assert unversioned_types == {InfrastructureType.PINECONE, InfrastructureType.S3_VECTORS}
    assert INFRASTRUCTURE_CATALOG[InfrastructureType.POSTGRES].minimum_server_version == "10"
    assert INFRASTRUCTURE_CATALOG[InfrastructureType.PGVECTOR].minimum_server_version == "13"


async def test_older_servers_are_rejected_and_cannot_be_activated(tmp_path, monkeypatch):
    client_builder = RecordingVectorStoreBuilder(reported_version="1.16.0")
    install_vector_store_builder(monkeypatch, client_builder)
    service = make_service(tmp_path)
    created = await service.create_connection(
        CreateInfrastructureConnectionRequest(
            infrastructure_type=InfrastructureType.QDRANT,
            display_name="Old Qdrant",
            settings={"url": "http://qdrant:6333"},
        ).draft
    )
    factory = make_factory(service)
    old_key = await key_of(service, created.connection_id)

    status = await run_infrastructure_connection_test(
        created.connection_id, connections=service, factory=factory
    )

    (check,) = status.checks
    assert status.state is ConnectionState.UNSUPPORTED
    assert check.succeeded is False
    assert check.error is not None
    assert "Qdrant 1.16.0 is older than the minimum supported 1.18" in check.error
    assert all(client.closed for client in client_builder.built_clients)
    with pytest.raises(InfrastructureUnavailableError, match="older than the minimum"):
        await factory.vector_store(old_key, ClientLeases())
    with pytest.raises(InfrastructureVersionNotSupportedError):
        await service.update_defaults({InfrastructureKind.VECTOR_STORE: created.connection_id})


async def _fail_before_the_checks(connection_id: str, **_: object) -> None:
    raise SecretDecryptionError(f"The saved secret of {connection_id} cannot be read.")


async def test_a_failed_connection_test_keeps_its_cause(tmp_path, monkeypatch):
    service = make_service(tmp_path, environment={"QDRANT_URL": "http://qdrant:6333"})
    monkeypatch.setattr(
        connection_testing_module, "run_infrastructure_connection_test", _fail_before_the_checks
    )

    await run_and_store_infrastructure_connection_test(
        "env:qdrant", connections=service, factory=make_factory(service)
    )

    status = await service.connection_status("env:qdrant")
    (check,) = status.checks
    assert status.state is ConnectionState.FAILING
    assert check.succeeded is False
    assert check.error == "The saved secret of env:qdrant cannot be read."


async def test_startup_probes_only_environment_and_builtin_connections(tmp_path, monkeypatch):
    service = make_service(
        tmp_path,
        environment={"QDRANT_URL": "http://qdrant:6333"},
        cipher=SecretCipher([Fernet.generate_key()]),
    )
    created = await service.create_connection(
        CreateInfrastructureConnectionRequest(
            infrastructure_type=InfrastructureType.NEO4J,
            display_name="Graph",
            settings={"uri": "bolt://graph:7687"},
            secrets={"password": SecretStr("graph-password-123")},
        ).draft
    )
    probed_connection_ids: list[str] = []
    monkeypatch.setattr(
        connection_testing_module,
        "run_and_store_infrastructure_connection_test",
        AsyncMock(
            side_effect=lambda connection_id, **_: probed_connection_ids.append(connection_id)
        ),
    )

    probed_count = await probe_read_only_infrastructure_connections(
        connections=service, factory=make_factory(service), stop_requested=asyncio.Event()
    )

    assert probed_count == len(probed_connection_ids)
    assert created.connection_id not in probed_connection_ids
    assert {"env:qdrant", SQLITE_CONNECTION_ID} <= set(probed_connection_ids)


async def test_stores_used_lists_each_active_store_with_its_version(tmp_path):
    service = make_service(tmp_path)
    resolver = InfrastructureResolver(connections=service)
    factory = make_factory(service)

    stores = await resolver.stores_used(factory.server_version_of)

    lexical_store = next(
        store for store in stores if store.kind is InfrastructureKind.LEXICAL_STORE
    )
    assert [store.kind for store in stores] == [InfrastructureKind.LEXICAL_STORE]
    assert lexical_store.connection_id == SQLITE_FTS5_CONNECTION_ID
    assert lexical_store.store_type is InfrastructureType.SQLITE_FTS5
    assert lexical_store.server_version
    await factory.close_all()


async def test_saved_mongodb_connections_are_removed_and_the_database_falls_back(tmp_path):
    store = prepared_connection_store(tmp_path / "control.sqlite3")
    saved_at = datetime(2026, 12, 8, tzinfo=UTC)
    await store.insert_connection(
        StoredConnection(
            connection_id="usr_mongodb",
            connection_domain=ConnectionDomain.INFRASTRUCTURE,
            connection_type="mongodb",
            display_name="Old MongoDB",
            settings={},
            secret_hints={},
            created_at=saved_at,
            updated_at=saved_at,
        )
    )
    await store.save_default(
        ConnectionDomain.INFRASTRUCTURE,
        ConnectionDefault(slot=InfrastructureKind.DATABASE.value, connection_id="usr_mongodb"),
    )
    service = make_service(tmp_path)

    removed = await service.remove_retired_connections()

    assert removed == ("usr_mongodb",)
    assert "usr_mongodb" not in {view.connection_id for view in await service.list_connections()}
    assert (await service.kind_default(InfrastructureKind.DATABASE)).source == "fallback"


async def test_boot_removes_the_retired_seed_testset_once_its_knowledge_base_is_gone(tmp_path):
    app_database = connected_app_database(tmp_path / "rag.sqlite3")
    testsets = app_database.testsets
    shipped_directory = build_harness(tmp_path / "kbs").settings.evaluation_testsets_directory
    (shipped,) = read_testset_files(shipped_directory)
    retired = testset_from_file(
        shipped.model_copy(update={"knowledge_base_ids": ["noctule_corp"]}),
        testset_id="noctule_corp",
        source="seed",
        recorded_at=datetime.now(UTC),
    )
    await testsets.save(retired)
    knowledge_bases_directory = tmp_path / "knowledge_bases"
    (knowledge_bases_directory / "noctule_corp").mkdir(parents=True)

    await retire_seed_testsets(testsets, knowledge_bases_directory)
    kept_while_present = await testsets.contains("noctule_corp")
    (knowledge_bases_directory / "noctule_corp").rmdir()
    await retire_seed_testsets(testsets, knowledge_bases_directory)

    assert kept_while_present is True
    assert await testsets.contains("noctule_corp") is False
