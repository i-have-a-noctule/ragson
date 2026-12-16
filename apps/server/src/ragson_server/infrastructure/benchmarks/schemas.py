from pathlib import Path

from ragson_sdk.core.schemas import FrozenModel


class BenchmarkFiles(FrozenModel):
    archive: Path
    testset: Path
