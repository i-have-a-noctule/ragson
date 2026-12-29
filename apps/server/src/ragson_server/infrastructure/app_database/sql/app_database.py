from pathlib import Path
from typing import override

from sqlalchemy import Connection, event, text
from sqlalchemy.engine.interfaces import DBAPIConnection
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from ragson_sdk.integrations.pgvector.database_url import psycopg_url
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.app_database.errors import AppDatabaseOperationError
from ragson_server.infrastructure.app_database.schemas import AppDatabaseName
from ragson_server.infrastructure.app_database.sql.app_settings import SqlAppSettingStore
from ragson_server.infrastructure.app_database.sql.chunk_contexts import SqlChunkContextStore
from ragson_server.infrastructure.app_database.sql.default_indexes import SqlDefaultIndexStore
from ragson_server.infrastructure.app_database.sql.entity_graphs import SqlEntityGraphRecords
from ragson_server.infrastructure.app_database.sql.evaluators import SqlEvaluatorStore
from ragson_server.infrastructure.app_database.sql.experiments import SqlExperimentStore
from ragson_server.infrastructure.app_database.sql.index_builds import SqlIndexBuildResumeStore
from ragson_server.infrastructure.app_database.sql.judge_prompts import SqlJudgePromptStore
from ragson_server.infrastructure.app_database.sql.mcp_clients import SqlMcpClientStore
from ragson_server.infrastructure.app_database.sql.migrations import migrate_sql_app_database
from ragson_server.infrastructure.app_database.sql.prompts import SqlPromptStore
from ragson_server.infrastructure.app_database.sql.tables import METADATA
from ragson_server.infrastructure.app_database.sql.testset_generations import (
    SqlTestsetGenerationResumeStore,
)
from ragson_server.infrastructure.app_database.sql.testset_rename import (
    rename_previous_testset_storage,
)
from ragson_server.infrastructure.app_database.sql.testsets import SqlTestsetStore

SQLITE_CONNECT_TIMEOUT_SECONDS = 10.0
REACHABILITY_QUERY = text("SELECT 1")
ENABLE_WRITE_AHEAD_LOGGING = "PRAGMA journal_mode=WAL"
VERSION_PART_SEPARATOR = "."
CONNECT_OPERATION = "connect"


def _prepare_sqlite_connection(
    database_connection: DBAPIConnection, _connection_record: object
) -> None:
    # The function of SQLite changes only ASCII letters, so ÁREA and área were two names.
    database_connection.create_function("lower", 1, str.lower, deterministic=True)
    cursor = database_connection.cursor()
    cursor.execute(ENABLE_WRITE_AHEAD_LOGGING)
    cursor.close()


def prepare_sql_app_database(connection: Connection) -> None:
    """Each step opens its own transaction, because SQLite rebuilds a table outside of one."""
    rename_previous_testset_storage(connection)
    with connection.begin():
        METADATA.create_all(connection)
    migrate_sql_app_database(connection)


class SqlAppDatabase(AppDatabase):
    name = AppDatabaseName.SQLITE
    vendor_errors = (SQLAlchemyError,)
    operation_error = AppDatabaseOperationError

    def __init__(self, *, engine: AsyncEngine, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._engine = engine
        self._testsets = SqlTestsetStore(engine=engine)
        self._experiments = SqlExperimentStore(engine=engine)
        self._index_builds = SqlIndexBuildResumeStore(engine=engine)
        self._testset_generations = SqlTestsetGenerationResumeStore(engine=engine)
        self._mcp_clients = SqlMcpClientStore(engine=engine)
        self._app_settings = SqlAppSettingStore(engine=engine)
        self._default_indexes = SqlDefaultIndexStore(engine=engine)
        self._prompts = SqlPromptStore(engine=engine)
        self._evaluators = SqlEvaluatorStore(engine=engine)
        self._judge_prompts = SqlJudgePromptStore(engine=engine)
        self._chunk_contexts = SqlChunkContextStore(engine=engine)
        self._entity_graphs = SqlEntityGraphRecords(engine=engine)

    @override
    async def _connect(self) -> None:
        async with self._engine.connect() as connection:
            await connection.run_sync(prepare_sql_app_database)

    @classmethod
    def for_sqlite(
        cls, *, database_path: Path, tracing: TracingRuntime | None = None
    ) -> "SqlAppDatabase":
        try:
            database_path.parent.mkdir(parents=True, exist_ok=True)
        except OSError as error:
            raise AppDatabaseOperationError(
                client=cls.__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error
        engine = create_async_engine(
            f"sqlite+aiosqlite:///{database_path}",
            connect_args={"timeout": SQLITE_CONNECT_TIMEOUT_SECONDS},
        )
        event.listen(engine.sync_engine, "connect", _prepare_sqlite_connection)
        return cls(engine=engine, tracing=tracing)

    @classmethod
    def for_postgres(
        cls, *, database_url: str, tracing: TracingRuntime | None = None
    ) -> "SqlAppDatabase":
        try:
            engine = create_async_engine(psycopg_url(database_url), pool_pre_ping=True)
        except (SQLAlchemyError, ValueError) as error:
            raise AppDatabaseOperationError(
                client=cls.__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error
        return PostgresAppDatabase(engine=engine, tracing=tracing)

    @property
    @override
    def testsets(self) -> SqlTestsetStore:
        return self._testsets

    @property
    @override
    def experiments(self) -> SqlExperimentStore:
        return self._experiments

    @property
    @override
    def index_builds(self) -> SqlIndexBuildResumeStore:
        return self._index_builds

    @property
    @override
    def testset_generations(self) -> SqlTestsetGenerationResumeStore:
        return self._testset_generations

    @property
    @override
    def mcp_clients(self) -> SqlMcpClientStore:
        return self._mcp_clients

    @property
    @override
    def app_settings(self) -> SqlAppSettingStore:
        return self._app_settings

    @property
    @override
    def default_indexes(self) -> SqlDefaultIndexStore:
        return self._default_indexes

    @property
    @override
    def prompts(self) -> SqlPromptStore:
        return self._prompts

    @property
    @override
    def evaluators(self) -> SqlEvaluatorStore:
        return self._evaluators

    @property
    @override
    def judge_prompts(self) -> SqlJudgePromptStore:
        return self._judge_prompts

    @property
    @override
    def chunk_contexts(self) -> SqlChunkContextStore:
        return self._chunk_contexts

    @property
    @override
    def entity_graphs(self) -> SqlEntityGraphRecords:
        return self._entity_graphs

    @override
    async def _ping(self) -> bool:
        async with self._engine.connect() as connection:
            await connection.execute(REACHABILITY_QUERY)
        return True

    @override
    async def _server_version(self) -> str | None:
        async with self._engine.connect() as connection:
            version_parts = connection.dialect.server_version_info or ()
        return VERSION_PART_SEPARATOR.join(str(part) for part in version_parts) or None

    @override
    async def _close(self) -> None:
        await self._engine.dispose()


class PostgresAppDatabase(SqlAppDatabase):
    name = AppDatabaseName.POSTGRES
