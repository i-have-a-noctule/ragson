import sys
from collections.abc import Generator, Sequence
from contextlib import contextmanager
from importlib.abc import MetaPathFinder
from threading import get_ident
from types import ModuleType
from typing import override


class _HiddenModules(MetaPathFinder):
    """Hides modules from one thread, because another one can import them at the same time."""

    def __init__(self, module_names: frozenset[str]) -> None:
        self._module_names = module_names
        self._thread_id = get_ident()

    @override
    def find_spec(
        self, fullname: str, path: Sequence[str] | None, target: ModuleType | None = None, /
    ) -> None:
        if fullname in self._module_names and get_ident() == self._thread_id:
            raise ModuleNotFoundError(f"{fullname} is hidden from this import", name=fullname)


@contextmanager
def hidden_from_imports(*module_names: str) -> Generator[None]:
    """A library imported inside reads an optional dependency as not installed."""
    hidden_modules = _HiddenModules(frozenset(module_names))
    # A new list each time: an import on another thread walks the old one, and a list that shrinks
    # under it would skip a finder.
    sys.meta_path = [hidden_modules, *sys.meta_path]
    try:
        yield
    finally:
        sys.meta_path = [finder for finder in sys.meta_path if finder is not hidden_modules]
