"""Runs inside the server image: imports each integration and checks the installed size."""

import importlib
import pkgutil
import sys
from collections.abc import Iterator
from pathlib import Path

import ragson_sdk.integrations

MAXIMUM_VENV_MEGABYTES = 2000
BYTES_PER_MEGABYTE = 1024 * 1024
# The integrations import these only when a local model loads, so their own import proves nothing.
DEFERRED_MODULES = ("lettucedetect.models.inference", "sentence_transformers", "torch")


def checked_module_names() -> Iterator[str]:
    package = ragson_sdk.integrations
    for module in pkgutil.walk_packages(package.__path__, f"{package.__name__}."):
        yield module.name
    yield from DEFERRED_MODULES


def import_failures() -> list[str]:
    failures = []
    for module_name in checked_module_names():
        try:
            importlib.import_module(module_name)
        except ImportError as error:
            failures.append(f"{module_name}: {error}")
    return failures


def venv_megabytes() -> int:
    files = (path for path in Path(sys.prefix).rglob("*") if path.is_file())
    return sum(path.lstat().st_size for path in files) // BYTES_PER_MEGABYTE


def main() -> int:
    problems = import_failures()
    installed_megabytes = venv_megabytes()
    sys.stdout.write(
        f"installed size: {installed_megabytes} MB, limit {MAXIMUM_VENV_MEGABYTES} MB\n"
    )
    if installed_megabytes > MAXIMUM_VENV_MEGABYTES:
        problems.append("the installed packages are over the size limit")
    sys.stdout.writelines(f"{problem}\n" for problem in problems)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
