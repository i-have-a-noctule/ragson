from datetime import datetime

from pydantic import ValidationError
from sqlalchemy import Connection, Engine, inspect, select, text

from rag_server.infrastructure.app_database.legacy_datasets import dataset_from_legacy
from rag_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from rag_server.infrastructure.app_database.sql.datasets import write_dataset
from rag_server.infrastructure.app_database.sql.tables import (
    DATASETS,
    EXPERIMENTS,
    LEGACY_EVALUATION_DATASETS,
)
from rag_server.logging_config import get_logger

EXPERIMENT_COLUMNS_ADDED_LATER = ("dataset_name", "knowledge_base_id")

logger = get_logger(__name__)


def migrate_sql_app_database(engine: Engine) -> None:
    with engine.begin() as connection:
        _add_missing_experiment_columns(connection)
        migrated_dataset_count = _migrate_legacy_evaluation_datasets(connection)
    if migrated_dataset_count:
        logger.info("legacy_evaluation_datasets_migrated", count=migrated_dataset_count)


def _add_missing_experiment_columns(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(EXPERIMENTS.name)
    }
    for column_name in EXPERIMENT_COLUMNS_ADDED_LATER:
        if column_name not in existing_column_names:
            connection.execute(
                text(f"ALTER TABLE {EXPERIMENTS.name} ADD COLUMN {column_name} TEXT")
            )


def _legacy_dataset_or_none(payload: str) -> LegacyEvaluationDataset | None:
    try:
        return LegacyEvaluationDataset.model_validate_json(payload)
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def _migrate_legacy_evaluation_datasets(connection: Connection) -> int:
    if not inspect(connection).has_table(LEGACY_EVALUATION_DATASETS.name):
        return 0
    stored_dataset_ids = set(connection.execute(select(DATASETS.c.dataset_id)).scalars())
    migrated_dataset_count = 0
    unreadable_dataset_count = 0
    for legacy_row in connection.execute(select(LEGACY_EVALUATION_DATASETS)).mappings().all():
        legacy_dataset = _legacy_dataset_or_none(legacy_row["payload"])
        if legacy_dataset is None:
            unreadable_dataset_count += 1
            continue
        if legacy_dataset.dataset_id in stored_dataset_ids:
            continue
        write_dataset(
            connection,
            dataset_from_legacy(
                legacy_dataset, recorded_at=datetime.fromisoformat(legacy_row["updated_at"])
            ),
        )
        stored_dataset_ids.add(legacy_dataset.dataset_id)
        migrated_dataset_count += 1
    if unreadable_dataset_count:
        logger.warning("legacy_evaluation_datasets_kept", unreadable_count=unreadable_dataset_count)
    else:
        LEGACY_EVALUATION_DATASETS.drop(connection)
    return migrated_dataset_count
