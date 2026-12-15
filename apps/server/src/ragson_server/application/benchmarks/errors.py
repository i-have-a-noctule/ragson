from typing import override


class BenchmarkError(Exception):
    pass


class UnknownBenchmarkError(BenchmarkError, KeyError):
    def __init__(self, *, benchmark_id: str) -> None:
        self.benchmark_id = benchmark_id
        super().__init__(benchmark_id)

    @override
    def __str__(self) -> str:
        return f"benchmark not found: {self.benchmark_id}"
