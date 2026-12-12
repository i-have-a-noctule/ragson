from collections.abc import Mapping
from importlib.resources import files
from types import MappingProxyType

from ragson_server.infrastructure.catalogs.schemas import ModelBenchmark, ModelBenchmarkSnapshot

SNAPSHOT_FILE_NAME = "model_benchmark_snapshot.json"

_SNAPSHOT = ModelBenchmarkSnapshot.model_validate_json(
    files("ragson_server.infrastructure.catalogs")
    .joinpath(SNAPSHOT_FILE_NAME)
    .read_text(encoding="utf-8")
)

# OpenRouter lowercases model ids (qwen/qwen3-embedding-0.6b) that MTEB names in mixed case.
MODEL_BENCHMARK_CATALOG: Mapping[str, ModelBenchmark] = MappingProxyType(
    {model_id.lower(): benchmark for model_id, benchmark in _SNAPSHOT.models.items()}
)


def model_benchmark(model_id: str) -> ModelBenchmark | None:
    return MODEL_BENCHMARK_CATALOG.get(model_id.lower())
