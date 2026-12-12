from pathlib import Path

DATABASE_DIRECTORY_MODE = 0o700
DATABASE_FILE_MODE = 0o600
SQLITE_SIDECAR_SUFFIXES = ("-wal", "-shm")


def prepare_private_database_file(database_path: Path) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True, mode=DATABASE_DIRECTORY_MODE)
    database_path.touch(mode=DATABASE_FILE_MODE, exist_ok=True)


def restrict_database_permissions(database_path: Path) -> None:
    candidate_paths = [
        database_path,
        *(
            database_path.with_name(database_path.name + suffix)
            for suffix in SQLITE_SIDECAR_SUFFIXES
        ),
    ]
    for candidate_path in candidate_paths:
        if candidate_path.exists():
            candidate_path.chmod(DATABASE_FILE_MODE)
