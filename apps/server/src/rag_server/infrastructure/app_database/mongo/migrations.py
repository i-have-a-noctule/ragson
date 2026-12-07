from collections.abc import Mapping
from datetime import UTC, datetime

from pydantic import ValidationError
from pymongo.collection import Collection
from pymongo.database import Database

from rag_server.infrastructure.app_database.legacy_datasets import dataset_from_legacy
from rag_server.infrastructure.app_database.mongo.datasets import (
    DOCUMENT_ID_FIELD,
    dataset_document,
    fields_without_document_id,
)
from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from rag_server.logging_config import get_logger

LEGACY_EVALUATION_DATASETS_COLLECTION = "evaluation_datasets"

logger = get_logger(__name__)


def _legacy_dataset_or_none(document: Mapping[str, object]) -> LegacyEvaluationDataset | None:
    try:
        return LegacyEvaluationDataset.model_validate(fields_without_document_id(document))
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def migrate_mongo_app_database(
    database: Database[MongoDocument], *, datasets_collection: Collection[MongoDocument]
) -> None:
    if LEGACY_EVALUATION_DATASETS_COLLECTION not in database.list_collection_names():
        return
    legacy_collection = database[LEGACY_EVALUATION_DATASETS_COLLECTION]
    migrated_at = datetime.now(UTC)
    migrated_dataset_count = 0
    unreadable_dataset_count = 0
    for legacy_document in legacy_collection.find({}):
        legacy_dataset = _legacy_dataset_or_none(legacy_document)
        if legacy_dataset is None:
            unreadable_dataset_count += 1
            continue
        dataset = dataset_from_legacy(legacy_dataset, recorded_at=migrated_at)
        datasets_collection.update_one(
            {DOCUMENT_ID_FIELD: dataset.dataset_id},
            {"$setOnInsert": dataset_document(dataset)},
            upsert=True,
        )
        migrated_dataset_count += 1
    logger.info("legacy_evaluation_datasets_migrated", count=migrated_dataset_count)
    if unreadable_dataset_count:
        logger.warning("legacy_evaluation_datasets_kept", unreadable_count=unreadable_dataset_count)
        return
    legacy_collection.drop()
