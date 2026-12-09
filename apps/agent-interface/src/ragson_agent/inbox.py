from pathlib import Path, PurePosixPath

from ragson_agent.errors import InboxPathError, MissingInboxError
from ragson_agent.schemas import InboxFile

MAXIMUM_LISTED_FILES = 500
PARENT_PART = ".."


class Inbox:
    def __init__(self, *, directory: Path) -> None:
        self._directory = directory

    def resolve(self, relative_path: str) -> Path:
        requested = PurePosixPath(relative_path)
        if requested.is_absolute() or Path(relative_path).is_absolute():
            raise InboxPathError(
                requested_path=relative_path, reason="give a path inside the inbox"
            )
        if PARENT_PART in requested.parts:
            raise InboxPathError(requested_path=relative_path, reason="'..' leaves the inbox")
        root = self._root()
        resolved = (root / requested).resolve()
        if not resolved.is_relative_to(root):
            raise InboxPathError(requested_path=relative_path, reason="the link leaves the inbox")
        if not resolved.is_file():
            raise InboxPathError(requested_path=relative_path, reason="no such file in the inbox")
        return resolved

    def list_files(self) -> list[InboxFile]:
        root = self._root()
        files: list[InboxFile] = []
        for candidate in sorted(root.rglob("*")):
            if len(files) >= MAXIMUM_LISTED_FILES:
                break
            resolved = candidate.resolve()
            if not resolved.is_relative_to(root) or not resolved.is_file():
                continue
            files.append(
                InboxFile(
                    path=candidate.relative_to(root).as_posix(),
                    size_bytes=resolved.stat().st_size,
                )
            )
        return files

    def _root(self) -> Path:
        root = self._directory.resolve()
        if not root.is_dir():
            raise MissingInboxError(inbox_directory=self._directory)
        return root
