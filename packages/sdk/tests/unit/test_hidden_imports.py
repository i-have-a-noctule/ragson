"""The import of a library without its large optional dependencies.

Catches:
- a graph driver that loads pandas and pyarrow, 70 MB that Ragson never uses
- a store of another thread that fails to import pandas while the graph driver loads
- a library that stays hidden after the import, so a later store can not start
"""

import importlib
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from ragson_sdk.core.hidden_imports import hidden_from_imports

IMPORT_THE_GRAPH_STORE = """
import sys
from ragson_sdk.integrations.memgraph.graph_store import MemgraphGraphStore
print(sorted({"neo4j", "pandas", "pyarrow"} & set(sys.modules)))
import pandas, pyarrow
"""


def test_the_graph_store_loads_its_driver_without_pandas_and_pyarrow():
    imported = subprocess.run(
        [sys.executable, "-c", IMPORT_THE_GRAPH_STORE], capture_output=True, text=True, check=True
    )

    assert imported.stdout.strip() == "['neo4j']"


def test_a_module_is_hidden_only_from_the_thread_and_the_time_of_the_import(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    (tmp_path / "optional_for_a_driver.py").write_text("LOADED = True\n", encoding="utf-8")
    monkeypatch.syspath_prepend(tmp_path)

    with hidden_from_imports("optional_for_a_driver"), ThreadPoolExecutor(1) as other_thread:
        with pytest.raises(ModuleNotFoundError, match="hidden from this import"):
            importlib.import_module("optional_for_a_driver")
        from_the_other_thread = other_thread.submit(
            importlib.import_module, "optional_for_a_driver"
        ).result()
    monkeypatch.delitem(sys.modules, "optional_for_a_driver")

    assert from_the_other_thread.LOADED is True
    assert importlib.import_module("optional_for_a_driver").LOADED is True
