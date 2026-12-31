import importlib

from ragson_sdk.core.hidden_imports import hidden_from_imports

# The driver imports both at once to accept their types in a query, which Ragson never sends.
with hidden_from_imports("pandas", "pyarrow"):
    importlib.import_module("neo4j")
