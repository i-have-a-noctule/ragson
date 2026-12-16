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


class BenchmarkAlreadyInstalledError(BenchmarkError):
    def __init__(self, *, benchmark_id: str, knowledge_base_id: str) -> None:
        self.benchmark_id = benchmark_id
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"benchmark {benchmark_id} is already installed as knowledge base {knowledge_base_id}"
        )


class BenchmarkInstallRunningError(BenchmarkError):
    def __init__(self, *, benchmark_id: str) -> None:
        self.benchmark_id = benchmark_id
        super().__init__(f"benchmark {benchmark_id} is already being installed")


class BenchmarkArchiveError(BenchmarkError):
    def __init__(self, *, benchmark_id: str, cause: str) -> None:
        self.benchmark_id = benchmark_id
        super().__init__(f"the files of benchmark {benchmark_id} are not usable: {cause}")
