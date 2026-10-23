from datetime import datetime

from pydantic import ValidationError
from sqlalchemy import Connection, Engine, MetaData, inspect, select, text
from sqlalchemy.schema import CreateTable

from rag_server.infrastructure.app_database.errors import AppDatabaseOperationError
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
DATASET_GENERATION_COLUMN = "generation"
DATASET_SOURCE_CONSTRAINT = "datasets_source_check"
GENERATED_SOURCE_LITERAL = "'generated'"
REBUILT_DATASETS_TABLE = "datasets_new"
SQLITE_DIALECT = "sqlite"
MIGRATION_CLIENT = "SqlAppDatabase"
MIGRATION_OPERATION = "dataset source migration"

logger = get_logger(__name__)


def migrate_sql_app_database(engine: Engine) -> None:
    is_sqlite = engine.dialect.name == SQLITE_DIALECT
    if is_sqlite:
        _rebuild_sqlite_datasets_if_needed(engine)
    with engine.begin() as connection:
        _add_missing_experiment_columns(connection)
        if not is_sqlite:
            _allow_generated_dataset_source(connection)
        _add_dataset_generation_column(connection)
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


def _sqlite_datasets_allow_generated_source(connection: Connection) -> bool:
    table_sql = connection.exec_driver_sql(
        f"SELECT sql FROM sqlite_master WHERE type = 'table' AND name = '{DATASETS.name}'"
    ).scalar_one_or_none()
    return table_sql is None or GENERATED_SOURCE_LITERAL in table_sql


# SQLite cannot alter a CHECK constraint, so the table is rebuilt with foreign keys off;
# that pragma is ignored inside a transaction, hence the separate connection-level steps.
def _rebuild_sqlite_datasets_if_needed(engine: Engine) -> None:
    with engine.connect() as connection:
        if _sqlite_datasets_allow_generated_source(connection):
            return
        foreign_keys_enabled = connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one()
        connection.commit()
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        connection.commit()
        try:
            with connection.begin():
                _rebuild_sqlite_datasets(connection)
        finally:
            connection.exec_driver_sql(f"PRAGMA foreign_keys={int(foreign_keys_enabled)}")
            connection.commit()
    logger.info("dataset_source_constraint_migrated", dialect=SQLITE_DIALECT)


def _rebuild_sqlite_datasets(connection: Connection) -> None:
    rebuilt_table = DATASETS.to_metadata(MetaData(), name=REBUILT_DATASETS_TABLE)
    current_columns = {column["name"] for column in inspect(connection).get_columns(DATASETS.name)}
    copied_columns = ", ".join(
        column.name for column in DATASETS.columns if column.name in current_columns
    )
    connection.exec_driver_sql(f"DROP TABLE IF EXISTS {REBUILT_DATASETS_TABLE}")
    connection.execute(CreateTable(rebuilt_table))
    connection.exec_driver_sql(
        f"INSERT INTO {REBUILT_DATASETS_TABLE} ({copied_columns}) "
        f"SELECT {copied_columns} FROM {DATASETS.name}"
    )
    connection.exec_driver_sql(f"DROP TABLE {DATASETS.name}")
    connection.exec_driver_sql(f"ALTER TABLE {REBUILT_DATASETS_TABLE} RENAME TO {DATASETS.name}")
    for index in DATASETS.indexes:
        index.create(connection, checkfirst=True)
    violations = connection.exec_driver_sql("PRAGMA foreign_key_check").all()
    if violations:
        raise AppDatabaseOperationError(
            client=MIGRATION_CLIENT,
            operation=MIGRATION_OPERATION,
            cause=f"{len(violations)} rows break a foreign key after rebuilding {DATASETS.name}",
        )


def _allow_generated_dataset_source(connection: Connection) -> None:
    source_constraint = next(
        (
            constraint
            for constraint in inspect(connection).get_check_constraints(DATASETS.name)
            if constraint["name"] == DATASET_SOURCE_CONSTRAINT
        ),
        None,
    )
    if source_constraint is None or GENERATED_SOURCE_LITERAL in source_constraint["sqltext"]:
        return
    connection.execute(
        text(f"ALTER TABLE {DATASETS.name} DROP CONSTRAINT {DATASET_SOURCE_CONSTRAINT}")
    )
    connection.execute(
        text(
            f"ALTER TABLE {DATASETS.name} ADD CONSTRAINT {DATASET_SOURCE_CONSTRAINT} "
            "CHECK (source IN ('user', 'seed', 'generated'))"
        )
    )
    logger.info("dataset_source_constraint_migrated", dialect=connection.dialect.name)


def _add_dataset_generation_column(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(DATASETS.name)
    }
    if DATASET_GENERATION_COLUMN not in existing_column_names:
        connection.execute(
            text(f"ALTER TABLE {DATASETS.name} ADD COLUMN {DATASET_GENERATION_COLUMN} TEXT")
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
