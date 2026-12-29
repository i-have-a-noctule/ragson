"""The rules of TESTS.md that a tool can check on the source of one test file."""

import ast
from collections.abc import Iterator
from pathlib import Path

TIERS = frozenset({"unit", "integration"})
TESTS_FOLDER = "tests"
REASONS_HEADING = "Catches:"
REASON_PREFIX = "- "
PROPERTY_LIBRARY = "hypothesis"
FIXED_WAIT = "sleep"
LOGIC_NODES = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.TryStar, ast.Match)


def rule_violations(path: Path, source: str) -> list[str]:
    return list(_violations(path, ast.parse(source)))


def _violations(path: Path, module: ast.Module) -> Iterator[str]:
    tier = _tier_of(path)
    if not _states_its_reasons(module):
        yield f"rule 1: {path} has no '{REASONS_HEADING}' list"
    if tier not in TIERS:
        yield f"rule 2: {path} is not in tests/unit or tests/integration"
    for line in _lines_of_logic(module):
        yield f"rule 11: {path}:{line} has logic in the body of a test"
    for line in _lines_of_waits(module):
        yield f"rule 13: {path}:{line} waits for a fixed time"
    if tier != "unit" and _imports_property_library(module):
        yield f"rule 17: {path} uses {PROPERTY_LIBRARY} outside the unit tier"


def _tier_of(path: Path) -> str | None:
    folders = path.parent.parts
    if TESTS_FOLDER not in folders:
        return None
    below_tests = folders[folders.index(TESTS_FOLDER) + 1 :]
    return below_tests[0] if below_tests else None


def _states_its_reasons(module: ast.Module) -> bool:
    _, heading, reasons = (ast.get_docstring(module) or "").partition(REASONS_HEADING)
    return bool(heading) and any(
        line.strip().startswith(REASON_PREFIX) for line in reasons.splitlines()
    )


def _lines_of_logic(module: ast.Module) -> Iterator[int]:
    for test in ast.walk(module):
        if isinstance(test, ast.FunctionDef | ast.AsyncFunctionDef) and test.name.startswith(
            "test_"
        ):
            yield from (node.lineno for node in ast.walk(test) if isinstance(node, LOGIC_NODES))


def _lines_of_waits(module: ast.Module) -> Iterator[int]:
    for node in ast.walk(module):
        match node:
            case ast.Call(func=ast.Name(id=name) | ast.Attribute(attr=name)) if name == FIXED_WAIT:
                yield node.lineno
            case _:
                pass


def _imports_property_library(module: ast.Module) -> bool:
    return any(name.partition(".")[0] == PROPERTY_LIBRARY for name in _imported_modules(module))


def _imported_modules(module: ast.Module) -> Iterator[str]:
    for node in ast.walk(module):
        match node:
            case ast.Import(names=names):
                yield from (alias.name for alias in names)
            case ast.ImportFrom(module=str(name)):
                yield name
            case _:
                pass
