from pymongo import MongoClient
from pymongo.errors import ConfigurationError, PyMongoError
from typing_extensions import override

from rag_sdk.tracing.base import TracingRuntime
from rag_server.infrastructure.app_database.base import AppDatabase
from rag_server.infrastructure.app_database.errors import AppDatabaseOperationError
from rag_server.infrastructure.app_database.mongo.datasets import MongoDatasetStore
from rag_server.infrastructure.app_database.mongo.experiments import MongoExperimentStore
from rag_server.infrastructure.app_database.mongo.history import (
    MongoDocument,
    MongoExecutionHistoryStore,
)
from rag_server.infrastructure.app_database.mongo.migrations import migrate_mongo_app_database
from rag_server.infrastructure.app_database.schemas import AppDatabaseName

DEFAULT_MONGODB_DATABASE_NAME = "rag"
SERVER_SELECTION_TIMEOUT_MS = 5000
EXECUTIONS_COLLECTION = "executions"
DATASETS_COLLECTION = "datasets"
EXPERIMENTS_COLLECTION = "experiments"
PING_COMMAND = "ping"
VERSION_FIELD = "version"
CONNECT_OPERATION = "connect"


class MongoAppDatabase(AppDatabase):
    name = AppDatabaseName.MONGODB
    vendor_errors = (PyMongoError,)

    def __init__(
        self,
        *,
        database_url: str,
        database_name: str = DEFAULT_MONGODB_DATABASE_NAME,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._client: MongoClient[MongoDocument] = MongoClient(
                database_url, serverSelectionTimeoutMS=SERVER_SELECTION_TIMEOUT_MS
            )
        except (ConfigurationError, ValueError) as error:
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error
        database = self._client[database_name]
        try:
            self._history = MongoExecutionHistoryStore(collection=database[EXECUTIONS_COLLECTION])
            self._datasets = MongoDatasetStore(collection=database[DATASETS_COLLECTION])
            self._experiments = MongoExperimentStore(collection=database[EXPERIMENTS_COLLECTION])
            migrate_mongo_app_database(database, datasets_collection=database[DATASETS_COLLECTION])
        except PyMongoError as error:
            self._client.close()
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error

    @property
    @override
    def history(self) -> MongoExecutionHistoryStore:
        return self._history

    @property
    @override
    def datasets(self) -> MongoDatasetStore:
        return self._datasets

    @property
    @override
    def experiments(self) -> MongoExperimentStore:
        return self._experiments

    @override
    def _ping(self) -> bool:
        self._client.admin.command(PING_COMMAND)
        return True

    @override
    def _server_version(self) -> str | None:
        return str(self._client.server_info()[VERSION_FIELD])

    @override
    def _close(self) -> None:
        self._client.close()
