from typing_extensions import override


class DatasetGenerationError(Exception):
    pass


class DatasetGenerationTooLargeError(DatasetGenerationError, ValueError):
    def __init__(self, *, case_count: int, maximum_cases: int) -> None:
        self.case_count = case_count
        self.maximum_cases = maximum_cases
        super().__init__(
            f"{case_count} cases were requested; a generated dataset has at most {maximum_cases}"
        )


class UnknownDatasetGenerationError(DatasetGenerationError, KeyError):
    def __init__(self, *, generation_id: str) -> None:
        self.generation_id = generation_id
        super().__init__(generation_id)

    @override
    def __str__(self) -> str:
        return f"dataset generation {self.generation_id} is no longer running"
