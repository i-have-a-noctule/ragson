from datetime import datetime

from pydantic import ValidationError
from sqlalchemy import Connection, MetaData, inspect, select, text
from sqlalchemy.schema import CreateTable

from ragson_server.infrastructure.app_database.errors import AppDatabaseOperationError
from ragson_server.infrastructure.app_database.legacy_testsets import testset_from_legacy
from ragson_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from ragson_server.infrastructure.app_database.sql.just_grep_rename import (
    rename_agentic_in_experiments,
)
from ragson_server.infrastructure.app_database.sql.tables import (
    EXPERIMENTS,
    LEGACY_EVALUATION_DATASETS,
    TESTSET_CASES,
    TESTSETS,
    testset_source_condition,
)
from ragson_server.infrastructure.app_database.sql.testsets import write_testset
from ragson_server.logging_config import get_logger

EXPERIMENT_COLUMNS_ADDED_LATER = ("testset_name", "knowledge_base_id", "contender_names")
TESTSET_GENERATION_COLUMN = "generation"
CASE_SOURCE_PAGE_COLUMN = "source_page"
TESTSET_SOURCE_CONSTRAINT = "testsets_source_check"
NEWEST_SOURCE_LITERAL = "'benchmark'"
REBUILT_TESTSETS_TABLE = "testsets_new"
SQLITE_DIALECT = "sqlite"
MIGRATION_CLIENT = "SqlAppDatabase"
MIGRATION_OPERATION = "testset source migration"

logger = get_logger(__name__)


def migrate_sql_app_database(connection: Connection) -> None:
    is_sqlite = connection.dialect.name == SQLITE_DIALECT
    if is_sqlite:
        _rebuild_sqlite_testsets_if_needed(connection)
    with connection.begin():
        _add_missing_experiment_columns(connection)
        if not is_sqlite:
            _allow_every_testset_source(connection)
        _add_testset_generation_column(connection)
        _add_case_source_page_column(connection)
        migrated_testset_count = _migrate_legacy_evaluation_datasets(connection)
        renamed_experiment_count = rename_agentic_in_experiments(connection)
    if renamed_experiment_count:
        logger.info("agentic_experiments_renamed", count=renamed_experiment_count)
    if migrated_testset_count:
        logger.info("legacy_evaluation_datasets_migrated", count=migrated_testset_count)


def _add_missing_experiment_columns(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(EXPERIMENTS.name)
    }
    for column_name in EXPERIMENT_COLUMNS_ADDED_LATER:
        if column_name not in existing_column_names:
            connection.execute(
                text(f"ALTER TABLE {EXPERIMENTS.name} ADD COLUMN {column_name} TEXT")
            )


def _sqlite_testsets_allow_every_source(connection: Connection) -> bool:
    table_sql = connection.exec_driver_sql(
        f"SELECT sql FROM sqlite_master WHERE type = 'table' AND name = '{TESTSETS.name}'"
    ).scalar_one_or_none()
    return table_sql is None or NEWEST_SOURCE_LITERAL in table_sql


# SQLite cannot alter a CHECK constraint, so the table is rebuilt with foreign keys off;
# that pragma is ignored inside a transaction, hence the separate connection-level steps.
def _rebuild_sqlite_testsets_if_needed(connection: Connection) -> None:
    allows_every_source = _sqlite_testsets_allow_every_source(connection)
    connection.commit()
    if allows_every_source:
        return
    foreign_keys_enabled = connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one()
    connection.commit()
    connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
    connection.commit()
    try:
        with connection.begin():
            _rebuild_sqlite_testsets(connection)
    finally:
        connection.exec_driver_sql(f"PRAGMA foreign_keys={int(foreign_keys_enabled)}")
        connection.commit()
    logger.info("testset_source_constraint_migrated", dialect=SQLITE_DIALECT)


def _rebuild_sqlite_testsets(connection: Connection) -> None:
    rebuilt_table = TESTSETS.to_metadata(MetaData(), name=REBUILT_TESTSETS_TABLE)
    current_columns = {column["name"] for column in inspect(connection).get_columns(TESTSETS.name)}
    copied_columns = ", ".join(
        column.name for column in TESTSETS.columns if column.name in current_columns
    )
    connection.exec_driver_sql(f"DROP TABLE IF EXISTS {REBUILT_TESTSETS_TABLE}")
    connection.execute(CreateTable(rebuilt_table))
    connection.exec_driver_sql(
        f"INSERT INTO {REBUILT_TESTSETS_TABLE} ({copied_columns}) "
        f"SELECT {copied_columns} FROM {TESTSETS.name}"
    )
    connection.exec_driver_sql(f"DROP TABLE {TESTSETS.name}")
    connection.exec_driver_sql(f"ALTER TABLE {REBUILT_TESTSETS_TABLE} RENAME TO {TESTSETS.name}")
    for index in TESTSETS.indexes:
        index.create(connection, checkfirst=True)
    violations = connection.exec_driver_sql("PRAGMA foreign_key_check").all()
    if violations:
        raise AppDatabaseOperationError(
            client=MIGRATION_CLIENT,
            operation=MIGRATION_OPERATION,
            cause=f"{len(violations)} rows break a foreign key after rebuilding {TESTSETS.name}",
        )


def _allow_every_testset_source(connection: Connection) -> None:
    source_constraint = next(
        (
            constraint
            for constraint in inspect(connection).get_check_constraints(TESTSETS.name)
            if constraint["name"] == TESTSET_SOURCE_CONSTRAINT
        ),
        None,
    )
    if source_constraint is None or NEWEST_SOURCE_LITERAL in source_constraint["sqltext"]:
        return
    connection.execute(
        text(f"ALTER TABLE {TESTSETS.name} DROP CONSTRAINT {TESTSET_SOURCE_CONSTRAINT}")
    )
    connection.execute(
        text(
            f"ALTER TABLE {TESTSETS.name} ADD CONSTRAINT {TESTSET_SOURCE_CONSTRAINT} "
            f"CHECK ({testset_source_condition()})"
        )
    )
    logger.info("testset_source_constraint_migrated", dialect=connection.dialect.name)


def _add_testset_generation_column(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(TESTSETS.name)
    }
    if TESTSET_GENERATION_COLUMN not in existing_column_names:
        connection.execute(
            text(f"ALTER TABLE {TESTSETS.name} ADD COLUMN {TESTSET_GENERATION_COLUMN} TEXT")
        )


def _add_case_source_page_column(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(TESTSET_CASES.name)
    }
    if CASE_SOURCE_PAGE_COLUMN not in existing_column_names:
        connection.execute(
            text(f"ALTER TABLE {TESTSET_CASES.name} ADD COLUMN {CASE_SOURCE_PAGE_COLUMN} INTEGER")
        )


def _legacy_testset_or_none(payload: str) -> LegacyEvaluationDataset | None:
    try:
        return LegacyEvaluationDataset.model_validate_json(payload)
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def _migrate_legacy_evaluation_datasets(connection: Connection) -> int:
    if not inspect(connection).has_table(LEGACY_EVALUATION_DATASETS.name):
        return 0
    stored_testset_ids = set(connection.execute(select(TESTSETS.c.testset_id)).scalars())
    migrated_testset_count = 0
    unreadable_testset_count = 0
    for legacy_row in connection.execute(select(LEGACY_EVALUATION_DATASETS)).mappings().all():
        legacy_testset = _legacy_testset_or_none(legacy_row["payload"])
        if legacy_testset is None:
            unreadable_testset_count += 1
            continue
        if legacy_testset.testset_id in stored_testset_ids:
            continue
        write_testset(
            connection,
            testset_from_legacy(
                legacy_testset, recorded_at=datetime.fromisoformat(legacy_row["updated_at"])
            ),
        )
        stored_testset_ids.add(legacy_testset.testset_id)
        migrated_testset_count += 1
    if unreadable_testset_count:
        logger.warning("legacy_evaluation_datasets_kept", unreadable_count=unreadable_testset_count)
    else:
        LEGACY_EVALUATION_DATASETS.drop(connection)
    return migrated_testset_count
