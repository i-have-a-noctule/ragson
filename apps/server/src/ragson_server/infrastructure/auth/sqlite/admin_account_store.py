import sqlite3
from contextlib import closing
from datetime import datetime
from importlib.resources import files
from pathlib import Path
from typing import override

from ragson_server.infrastructure.auth.base import AdminAccountStore
from ragson_server.infrastructure.auth.errors import (
    AdminAccountExistsError,
    AdminAccountMissingError,
    AdminAccountStoreError,
)
from ragson_server.infrastructure.auth.schemas import StoredAdminAccount
from ragson_server.infrastructure.sqlite_files import (
    prepare_private_database_file,
    restrict_database_permissions,
)

SCHEMA_SQL = (
    files("ragson_server.infrastructure.auth.sqlite")
    .joinpath("schema.sql")
    .read_text(encoding="utf-8")
)
CONNECT_TIMEOUT_SECONDS = 10.0
ADMIN_ACCOUNT_ID = 1
SELECT_ACCOUNT = (
    "SELECT username, password_hash, session_version, created_at, updated_at "
    "FROM admin_account WHERE id = :id"
)
INSERT_ACCOUNT = (
    "INSERT INTO admin_account "
    "(id, username, password_hash, session_version, created_at, updated_at) "
    "VALUES (:id, :username, :password_hash, :session_version, :created_at, :updated_at)"
)
UPDATE_PASSWORD = (
    "UPDATE admin_account SET password_hash = :password_hash, "
    "session_version = session_version + 1, updated_at = :updated_at "
    "WHERE id = :id RETURNING session_version"
)
INCREMENT_SESSION_VERSION = (
    "UPDATE admin_account SET session_version = session_version + 1, updated_at = :updated_at "
    "WHERE id = :id RETURNING session_version"
)

SqlParameters = dict[str, str | int]


def _account_from_row(row: sqlite3.Row) -> StoredAdminAccount:
    return StoredAdminAccount(
        username=row["username"],
        password_hash=row["password_hash"],
        session_version=row["session_version"],
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
    )


class SQLiteAdminAccountStore(AdminAccountStore):
    def __init__(self, *, database_path: Path) -> None:
        self._database_path = database_path
        try:
            prepare_private_database_file(database_path)
            with closing(self._connect()) as connection, connection:
                connection.executescript(SCHEMA_SQL)
            restrict_database_permissions(database_path)
        except (OSError, sqlite3.Error) as error:
            raise AdminAccountStoreError(operation="open", cause=str(error)) from error

    @override
    def _get(self) -> StoredAdminAccount | None:
        try:
            with closing(self._connect()) as connection:
                row = connection.execute(SELECT_ACCOUNT, {"id": ADMIN_ACCOUNT_ID}).fetchone()
        except sqlite3.Error as error:
            raise AdminAccountStoreError(operation="read", cause=str(error)) from error
        return _account_from_row(row) if row else None

    @override
    def _create(self, account: StoredAdminAccount) -> None:
        parameters: SqlParameters = {
            "id": ADMIN_ACCOUNT_ID,
            "username": account.username,
            "password_hash": account.password_hash,
            "session_version": account.session_version,
            "created_at": account.created_at.isoformat(),
            "updated_at": account.updated_at.isoformat(),
        }
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute(INSERT_ACCOUNT, parameters)
        except sqlite3.IntegrityError as error:
            raise AdminAccountExistsError() from error
        except sqlite3.Error as error:
            raise AdminAccountStoreError(operation="create", cause=str(error)) from error

    @override
    def _update_password(self, *, password_hash: str, updated_at: datetime) -> int:
        return self._write_returning_version(
            "update_password",
            UPDATE_PASSWORD,
            {
                "id": ADMIN_ACCOUNT_ID,
                "password_hash": password_hash,
                "updated_at": updated_at.isoformat(),
            },
        )

    @override
    def _increment_session_version(self, *, updated_at: datetime) -> int:
        return self._write_returning_version(
            "increment_session_version",
            INCREMENT_SESSION_VERSION,
            {"id": ADMIN_ACCOUNT_ID, "updated_at": updated_at.isoformat()},
        )

    def _write_returning_version(
        self, operation: str, statement: str, parameters: SqlParameters
    ) -> int:
        try:
            with closing(self._connect()) as connection, connection:
                row = connection.execute(statement, parameters).fetchone()
        except sqlite3.Error as error:
            raise AdminAccountStoreError(operation=operation, cause=str(error)) from error
        if row is None:
            raise AdminAccountMissingError(operation=operation)
        return int(row["session_version"])

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self._database_path, timeout=CONNECT_TIMEOUT_SECONDS)
        connection.row_factory = sqlite3.Row
        return connection
