from collections.abc import Mapping
from datetime import UTC, datetime

from pydantic import ValidationError
from pymongo.collection import Collection
from pymongo.database import Database

from rag_server.infrastructure.app_database.legacy_testsets import testset_from_legacy
from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.infrastructure.app_database.mongo.testsets import (
    DOCUMENT_ID_FIELD,
    fields_without_document_id,
    testset_document,
)
from rag_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from rag_server.logging_config import get_logger

LEGACY_EVALUATION_DATASETS_COLLECTION = "evaluation_datasets"

logger = get_logger(__name__)


def _legacy_testset_or_none(document: Mapping[str, object]) -> LegacyEvaluationDataset | None:
    try:
        return LegacyEvaluationDataset.model_validate(fields_without_document_id(document))
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def migrate_mongo_app_database(
    database: Database[MongoDocument], *, testsets_collection: Collection[MongoDocument]
) -> None:
    if LEGACY_EVALUATION_DATASETS_COLLECTION not in database.list_collection_names():
        return
    legacy_collection = database[LEGACY_EVALUATION_DATASETS_COLLECTION]
    migrated_at = datetime.now(UTC)
    migrated_testset_count = 0
    unreadable_testset_count = 0
    for legacy_document in legacy_collection.find({}):
        legacy_testset = _legacy_testset_or_none(legacy_document)
        if legacy_testset is None:
            unreadable_testset_count += 1
            continue
        testset = testset_from_legacy(legacy_testset, recorded_at=migrated_at)
        testsets_collection.update_one(
            {DOCUMENT_ID_FIELD: testset.testset_id},
            {"$setOnInsert": testset_document(testset)},
            upsert=True,
        )
        migrated_testset_count += 1
    logger.info("legacy_evaluation_datasets_migrated", count=migrated_testset_count)
    if unreadable_testset_count:
        logger.warning("legacy_evaluation_datasets_kept", unreadable_count=unreadable_testset_count)
        return
    legacy_collection.drop()
