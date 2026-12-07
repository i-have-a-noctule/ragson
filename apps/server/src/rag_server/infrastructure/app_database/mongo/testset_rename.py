from pymongo.database import Database

from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.logging_config import get_logger

# Testsets were called datasets; databases created before the rename still use these names.
PREVIOUS_TESTSETS_COLLECTION = "datasets"
PREVIOUS_TESTSET_FIELDS = {"dataset_id": "testset_id"}
PREVIOUS_EXPERIMENT_FIELDS = {"dataset_id": "testset_id", "dataset_name": "testset_name"}

logger = get_logger(__name__)


def rename_previous_testset_storage(
    database: Database[MongoDocument],
    *,
    testsets_collection_name: str,
    experiments_collection_name: str,
) -> None:
    """Move the datasets collection and the dataset fields of an older database to testset names.

    Runs before the stores open their collections, so the old documents are not hidden behind an
    empty testsets collection. Each step only changes documents that still use an old name.
    """
    collection_names = database.list_collection_names()
    if PREVIOUS_TESTSETS_COLLECTION in collection_names:
        if testsets_collection_name not in collection_names:
            database[PREVIOUS_TESTSETS_COLLECTION].rename(testsets_collection_name)
            logger.info(
                "testset_storage_renamed",
                collection=testsets_collection_name,
            )
        else:
            logger.warning(
                "previous_testsets_collection_kept",
                collection=PREVIOUS_TESTSETS_COLLECTION,
                reason="a testsets collection already exists",
            )
    _rename_fields(database, testsets_collection_name, PREVIOUS_TESTSET_FIELDS)
    _rename_fields(database, experiments_collection_name, PREVIOUS_EXPERIMENT_FIELDS)


def _rename_fields(
    database: Database[MongoDocument], collection_name: str, field_names: dict[str, str]
) -> None:
    for previous_name, new_name in field_names.items():
        result = database[collection_name].update_many(
            {previous_name: {"$exists": True}}, {"$rename": {previous_name: new_name}}
        )
        if result.modified_count:
            logger.info(
                "testset_fields_renamed",
                collection=collection_name,
                field=new_name,
                count=result.modified_count,
            )
