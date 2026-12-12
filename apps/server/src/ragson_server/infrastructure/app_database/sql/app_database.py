import sqlite3
from pathlib import Path
from typing import override

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.exc import SQLAlchemyError

from ragson_sdk.integrations.pgvector.database_url import psycopg_url
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.app_database.errors import AppDatabaseOperationError
from ragson_server.infrastructure.app_database.schemas import AppDatabaseName
from ragson_server.infrastructure.app_database.sql.app_settings import SqlAppSettingStore
from ragson_server.infrastructure.app_database.sql.chunk_contexts import SqlChunkContextStore
from ragson_server.infrastructure.app_database.sql.evaluators import SqlEvaluatorStore
from ragson_server.infrastructure.app_database.sql.experiments import SqlExperimentStore
from ragson_server.infrastructure.app_database.sql.index_builds import SqlIndexBuildResumeStore
from ragson_server.infrastructure.app_database.sql.judge_prompts import SqlJudgePromptStore
from ragson_server.infrastructure.app_database.sql.mcp_clients import SqlMcpClientStore
from ragson_server.infrastructure.app_database.sql.migrations import migrate_sql_app_database
from ragson_server.infrastructure.app_database.sql.prompts import SqlPromptStore
from ragson_server.infrastructure.app_database.sql.tables import METADATA
from ragson_server.infrastructure.app_database.sql.testset_rename import (
    rename_previous_testset_storage,
)
from ragson_server.infrastructure.app_database.sql.testsets import SqlTestsetStore

SQLITE_CONNECT_TIMEOUT_SECONDS = 10.0
REACHABILITY_QUERY = text("SELECT 1")
ENABLE_WRITE_AHEAD_LOGGING = "PRAGMA journal_mode=WAL"
VERSION_PART_SEPARATOR = "."
CONNECT_OPERATION = "connect"


def _enable_write_ahead_logging(
    database_connection: sqlite3.Connection, _connection_record: object
) -> None:
    database_connection.execute(ENABLE_WRITE_AHEAD_LOGGING)


class SqlAppDatabase(AppDatabase):
    name = AppDatabaseName.SQLITE
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        try:
            rename_previous_testset_storage(engine)
            METADATA.create_all(engine)
            migrate_sql_app_database(engine)
        except self.vendor_errors as error:
            engine.dispose()
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error
        self._engine = engine
        self._testsets = SqlTestsetStore(engine=engine)
        self._experiments = SqlExperimentStore(engine=engine)
        self._index_builds = SqlIndexBuildResumeStore(engine=engine)
        self._mcp_clients = SqlMcpClientStore(engine=engine)
        self._app_settings = SqlAppSettingStore(engine=engine)
        self._prompts = SqlPromptStore(engine=engine)
        self._evaluators = SqlEvaluatorStore(engine=engine)
        self._judge_prompts = SqlJudgePromptStore(engine=engine)
        self._chunk_contexts = SqlChunkContextStore(engine=engine)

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
        engine = create_engine(
            f"sqlite:///{database_path}",
            connect_args={"timeout": SQLITE_CONNECT_TIMEOUT_SECONDS},
        )
        event.listen(engine, "connect", _enable_write_ahead_logging)
        return cls(engine=engine, tracing=tracing)

    @classmethod
    def for_postgres(
        cls, *, database_url: str, tracing: TracingRuntime | None = None
    ) -> "SqlAppDatabase":
        try:
            engine = create_engine(psycopg_url(database_url), pool_pre_ping=True)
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
    def mcp_clients(self) -> SqlMcpClientStore:
        return self._mcp_clients

    @property
    @override
    def app_settings(self) -> SqlAppSettingStore:
        return self._app_settings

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

    @override
    def _ping(self) -> bool:
        with self._engine.connect() as connection:
            connection.execute(REACHABILITY_QUERY)
        return True

    @override
    def _server_version(self) -> str | None:
        with self._engine.connect() as connection:
            version_parts = connection.dialect.server_version_info or ()
        return VERSION_PART_SEPARATOR.join(str(part) for part in version_parts) or None

    @override
    def _close(self) -> None:
        self._engine.dispose()


class PostgresAppDatabase(SqlAppDatabase):
    name = AppDatabaseName.POSTGRES
