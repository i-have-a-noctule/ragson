import os
from collections.abc import Iterator
from pathlib import Path


def is_file(path: str) -> bool:
    """A scan asks this for every file, and building a `Path` costs more than the answer."""
    return os.path.isfile(path)  # noqa: PTH113


def files_under(root: Path, *, include_hidden: bool) -> Iterator[os.DirEntry[str]]:
    """Every file under the root, in no order. The entries carry the type that the folder read
    already gave, so a walk costs one call for each folder and not one for each file."""
    open_folders = [os.fspath(root)]
    while open_folders:
        with os.scandir(open_folders.pop()) as entries:
            for entry in entries:
                if not include_hidden and entry.name.startswith("."):
                    continue
                if entry.is_dir(follow_symlinks=False):
                    open_folders.append(entry.path)
                elif entry.is_file():
                    yield entry


def markdown_paths(root: Path) -> list[str]:
    """The visible Markdown files, relative to the root, in the order of their folders."""
    prefix_length = len(os.fspath(root)) + 1
    return sorted(
        (
            entry.path[prefix_length:].replace(os.sep, "/")
            for entry in files_under(root, include_hidden=False)
            if entry.name.endswith(".md")
        ),
        key=lambda path: path.split("/"),
    )
