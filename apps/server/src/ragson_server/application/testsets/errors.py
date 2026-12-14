from collections.abc import Sequence
from typing import override


class TestsetError(Exception):
    pass


class TestsetCaseLimitError(TestsetError):
    def __init__(self, *, testset_id: str, maximum_cases: int) -> None:
        super().__init__(f"testset {testset_id} already has the maximum of {maximum_cases} cases")
        self.testset_id = testset_id
        self.maximum_cases = maximum_cases


class TestsetNotAssignedError(TestsetError):
    def __init__(self, *, testset_id: str, knowledge_base_id: str) -> None:
        super().__init__(
            f"testset {testset_id} is not assigned to knowledge base {knowledge_base_id}"
        )
        self.testset_id = testset_id
        self.knowledge_base_id = knowledge_base_id


class EmptyTestsetSelectionError(TestsetError):
    def __init__(self, *, testset_id: str) -> None:
        super().__init__(f"testset {testset_id} has no cases to run")
        self.testset_id = testset_id


class UnknownExperimentCasesError(TestsetError, KeyError):
    def __init__(self, *, testset_id: str, case_ids: Sequence[str]) -> None:
        self.testset_id = testset_id
        self.case_ids = tuple(case_ids)
        super().__init__(testset_id)

    @override
    def __str__(self) -> str:
        return f"unknown cases in testset {self.testset_id}: {', '.join(self.case_ids)}"
