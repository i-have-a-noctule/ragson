from typing import override

from ragson_server.infrastructure.app_database.schemas import TestsetDepth


class TestsetGenerationError(Exception):
    pass


class TestsetGenerationTooLargeError(TestsetGenerationError, ValueError):
    def __init__(self, *, depth: TestsetDepth, case_count: int, maximum_cases: int) -> None:
        self.depth = depth
        self.case_count = case_count
        self.maximum_cases = maximum_cases
        super().__init__(
            f"The {depth} depth writes {case_count} cases; this server allows at most "
            f"{maximum_cases} (TESTSET_GENERATION_MAX_CASES)"
        )


class TestsetGenerationRateLimitedError(TestsetGenerationError):
    def __init__(self) -> None:
        super().__init__(
            "the model provider kept refusing calls for its rate limit; the kept cases are saved "
            "and the next server start continues this generation from its last batch"
        )


class TestsetGenerationPausedError(TestsetGenerationError):
    def __init__(self, *, cause: str) -> None:
        super().__init__(
            f"{cause.rstrip('.')}; the kept cases are saved and the next server start continues "
            "this generation from its last batch"
        )


class TestsetGenerationNotRunningError(TestsetGenerationError):
    def __init__(self, *, generation_id: str) -> None:
        self.generation_id = generation_id
        super().__init__(f"testset generation {generation_id} is not running, so it can not stop")


class UnknownTestsetGenerationError(TestsetGenerationError, KeyError):
    def __init__(self, *, generation_id: str) -> None:
        self.generation_id = generation_id
        super().__init__(generation_id)

    @override
    def __str__(self) -> str:
        return f"testset generation {self.generation_id} is no longer running"
