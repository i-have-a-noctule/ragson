from typing import override

from pymongo import MongoClient
from pymongo.errors import ConfigurationError, PyMongoError

from rag_sdk.tracing.base import TracingRuntime
from rag_server.infrastructure.app_database.base import AppDatabase
from rag_server.infrastructure.app_database.errors import AppDatabaseOperationError
from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.infrastructure.app_database.mongo.experiments import MongoExperimentStore
from rag_server.infrastructure.app_database.mongo.index_builds import MongoIndexBuildResumeStore
from rag_server.infrastructure.app_database.mongo.migrations import migrate_mongo_app_database
from rag_server.infrastructure.app_database.mongo.testset_rename import (
    rename_previous_testset_storage,
)
from rag_server.infrastructure.app_database.mongo.testsets import MongoTestsetStore
from rag_server.infrastructure.app_database.schemas import AppDatabaseName

DEFAULT_MONGODB_DATABASE_NAME = "rag"
SERVER_SELECTION_TIMEOUT_MS = 5000
TESTSETS_COLLECTION = "testsets"
EXPERIMENTS_COLLECTION = "experiments"
PENDING_INDEX_BUILDS_COLLECTION = "pending_index_builds"
EMBEDDING_BATCH_CHECKPOINTS_COLLECTION = "embedding_batch_checkpoints"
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
            rename_previous_testset_storage(
                database,
                testsets_collection_name=TESTSETS_COLLECTION,
                experiments_collection_name=EXPERIMENTS_COLLECTION,
            )
            self._testsets = MongoTestsetStore(collection=database[TESTSETS_COLLECTION])
            self._experiments = MongoExperimentStore(collection=database[EXPERIMENTS_COLLECTION])
            self._index_builds = MongoIndexBuildResumeStore(
                pending_builds=database[PENDING_INDEX_BUILDS_COLLECTION],
                checkpoints=database[EMBEDDING_BATCH_CHECKPOINTS_COLLECTION],
            )
            migrate_mongo_app_database(database, testsets_collection=database[TESTSETS_COLLECTION])
        except PyMongoError as error:
            self._client.close()
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error

    @property
    @override
    def testsets(self) -> MongoTestsetStore:
        return self._testsets

    @property
    @override
    def experiments(self) -> MongoExperimentStore:
        return self._experiments

    @property
    @override
    def index_builds(self) -> MongoIndexBuildResumeStore:
        return self._index_builds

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
