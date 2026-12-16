class BenchmarkDownloadError(Exception):
    def __init__(self, *, benchmark_id: str, cause: str) -> None:
        self.benchmark_id = benchmark_id
        super().__init__(f"downloading benchmark {benchmark_id} failed: {cause}")
