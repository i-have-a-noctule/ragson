from typing import override


class TestsetGenerationError(Exception):
    pass


class TestsetGenerationTooLargeError(TestsetGenerationError, ValueError):
    def __init__(self, *, case_count: int, maximum_cases: int) -> None:
        self.case_count = case_count
        self.maximum_cases = maximum_cases
        super().__init__(
            f"{case_count} cases were requested; a generated testset has at most {maximum_cases}"
        )


class UnknownTestsetGenerationError(TestsetGenerationError, KeyError):
    def __init__(self, *, generation_id: str) -> None:
        self.generation_id = generation_id
        super().__init__(generation_id)

    @override
    def __str__(self) -> str:
        return f"testset generation {self.generation_id} is no longer running"
