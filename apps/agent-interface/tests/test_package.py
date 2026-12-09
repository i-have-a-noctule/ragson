import importlib


def test_the_package_imports_without_the_server() -> None:
    assert importlib.import_module("ragson_agent") is not None
