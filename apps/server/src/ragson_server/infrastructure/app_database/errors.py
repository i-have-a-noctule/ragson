from typing import override

from ragson_sdk.core.errors import ManagedClientOperationError


class AppDatabaseError(Exception):
    pass


class AppDatabaseOperationError(AppDatabaseError, ManagedClientOperationError):
    pass


class UnknownTestsetError(AppDatabaseError, KeyError):
    def __init__(self, *, testset_id: str) -> None:
        self.testset_id = testset_id
        super().__init__(testset_id)

    @override
    def __str__(self) -> str:
        return f"testset not found: {self.testset_id}"


class UnknownTestsetCaseError(AppDatabaseError, KeyError):
    def __init__(self, *, testset_id: str, case_id: str) -> None:
        self.testset_id = testset_id
        self.case_id = case_id
        super().__init__(case_id)

    @override
    def __str__(self) -> str:
        return f"case {self.case_id} not found in testset {self.testset_id}"


class UnknownExperimentError(AppDatabaseError, KeyError):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(experiment_id)

    @override
    def __str__(self) -> str:
        return f"experiment not found: {self.experiment_id}"


class SavedPromptNameTakenError(AppDatabaseError, ValueError):
    def __init__(self, *, name: str) -> None:
        self.name = name
        super().__init__(f"a prompt named {name!r} already exists")


class SavedEvaluatorNameTakenError(AppDatabaseError, ValueError):
    def __init__(self, *, name: str) -> None:
        self.name = name
        super().__init__(f"an evaluator named {name!r} already exists")
