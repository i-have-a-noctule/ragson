from sqlalchemy import Connection, Engine, Table, inspect, text

from ragson_server.infrastructure.app_database.sql.migrations import TESTSET_SOURCE_CONSTRAINT
from ragson_server.infrastructure.app_database.sql.tables import (
    EXPERIMENTS,
    TESTSET_CASES,
    TESTSET_KNOWLEDGE_BASES,
    TESTSETS,
)
from ragson_server.logging_config import get_logger

# Testsets were called datasets; databases created before the rename still use these names.
PREVIOUS_TABLE_NAMES: dict[str, Table] = {
    "datasets": TESTSETS,
    "dataset_cases": TESTSET_CASES,
    "dataset_knowledge_bases": TESTSET_KNOWLEDGE_BASES,
}
PREVIOUS_COLUMN_NAMES: dict[Table, dict[str, str]] = {
    TESTSETS: {"dataset_id": "testset_id"},
    TESTSET_CASES: {"dataset_id": "testset_id"},
    TESTSET_KNOWLEDGE_BASES: {"dataset_id": "testset_id"},
    EXPERIMENTS: {"dataset_id": "testset_id", "dataset_name": "testset_name"},
}
PREVIOUS_INDEX_NAMES: dict[str, Table] = {
    "datasets_by_name": TESTSETS,
    "dataset_knowledge_bases_by_knowledge_base": TESTSET_KNOWLEDGE_BASES,
}
PREVIOUS_SOURCE_CONSTRAINT = "datasets_source_check"
SQLITE_DIALECT = "sqlite"

logger = get_logger(__name__)


def rename_previous_testset_storage(engine: Engine) -> None:
    """Rename the dataset tables, columns and indexes of an older database to their testset names.

    Runs before the tables are created, so an older database keeps its rows instead of getting
    empty testset tables next to them. Each step only runs while the old name is still there.
    """
    with engine.begin() as connection:
        renamed_tables = _rename_tables(connection)
        renamed_columns = _rename_columns(connection)
        renamed_indexes = _rename_indexes(connection)
        if connection.dialect.name != SQLITE_DIALECT:
            _rename_source_constraint(connection)
    if renamed_tables or renamed_columns or renamed_indexes:
        logger.info(
            "testset_storage_renamed",
            tables=renamed_tables,
            columns=renamed_columns,
            indexes=renamed_indexes,
        )


def _rename_tables(connection: Connection) -> list[str]:
    existing_tables = set(inspect(connection).get_table_names())
    renamed: list[str] = []
    for previous_name, table in PREVIOUS_TABLE_NAMES.items():
        if previous_name in existing_tables and table.name not in existing_tables:
            connection.execute(text(f"ALTER TABLE {previous_name} RENAME TO {table.name}"))
            renamed.append(table.name)
    return renamed


def _rename_columns(connection: Connection) -> list[str]:
    inspector = inspect(connection)
    existing_tables = set(inspector.get_table_names())
    renamed: list[str] = []
    for table, column_names in PREVIOUS_COLUMN_NAMES.items():
        if table.name not in existing_tables:
            continue
        existing_columns = {column["name"] for column in inspector.get_columns(table.name)}
        for previous_name, new_name in column_names.items():
            if previous_name in existing_columns and new_name not in existing_columns:
                connection.execute(
                    text(f"ALTER TABLE {table.name} RENAME COLUMN {previous_name} TO {new_name}")
                )
                renamed.append(f"{table.name}.{new_name}")
    return renamed


def _rename_indexes(connection: Connection) -> list[str]:
    inspector = inspect(connection)
    existing_tables = set(inspector.get_table_names())
    renamed: list[str] = []
    for previous_name, table in PREVIOUS_INDEX_NAMES.items():
        if table.name not in existing_tables:
            continue
        index_names = {index["name"] for index in inspector.get_indexes(table.name)}
        if previous_name in index_names:
            connection.execute(text(f"DROP INDEX {previous_name}"))
            renamed.append(previous_name)
        # create_all skips tables that exist, so a renamed table gets its indexes here.
        for index in table.indexes:
            index.create(connection, checkfirst=True)
    return renamed


def _rename_source_constraint(connection: Connection) -> None:
    inspector = inspect(connection)
    if not inspector.has_table(TESTSETS.name):
        return
    constraint_names = {
        constraint["name"] for constraint in inspector.get_check_constraints(TESTSETS.name)
    }
    if PREVIOUS_SOURCE_CONSTRAINT in constraint_names:
        connection.execute(
            text(
                f"ALTER TABLE {TESTSETS.name} RENAME CONSTRAINT "
                f"{PREVIOUS_SOURCE_CONSTRAINT} TO {TESTSET_SOURCE_CONSTRAINT}"
            )
        )
