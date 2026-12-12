from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock

from ladybug import Database

BUFFER_POOL_BYTES = 256 * 1024 * 1024
# The engine reserves this much address space when it opens. Its default of 8 TB fails in a
# container with a memory limit.
MAXIMUM_DATABASE_BYTES = 16 * 1024 * 1024 * 1024


@dataclass
class SharedDatabase:
    """The one read-write database that this process opens per path, and the lock of its writers."""

    database: Database
    write_lock: Lock = field(default_factory=Lock)
    users: int = 0


# LadybugDB refuses to open one path twice, and the server holds two clients of a connection while
# the user tests it or renames it.
_open_databases: dict[Path, SharedDatabase] = {}
_registry_lock = Lock()


def acquire_database(path: Path) -> SharedDatabase:
    resolved_path = path.resolve()
    with _registry_lock:
        shared = _open_databases.get(resolved_path)
        if shared is None:
            resolved_path.parent.mkdir(parents=True, exist_ok=True)
            shared = SharedDatabase(
                database=Database(
                    resolved_path,
                    buffer_pool_size=BUFFER_POOL_BYTES,
                    max_db_size=MAXIMUM_DATABASE_BYTES,
                )
            )
            _open_databases[resolved_path] = shared
        shared.users += 1
        return shared


def release_database(path: Path) -> None:
    resolved_path = path.resolve()
    with _registry_lock:
        shared = _open_databases[resolved_path]
        shared.users -= 1
        if shared.users == 0:
            del _open_databases[resolved_path]
            shared.database.close()
