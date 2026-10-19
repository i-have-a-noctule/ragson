from typing_extensions import override

from rag_sdk.core.errors import ManagedClientOperationError


class AppDatabaseError(Exception):
    pass


class AppDatabaseOperationError(AppDatabaseError, ManagedClientOperationError):
    pass


class UnknownExecutionError(AppDatabaseError, KeyError):
    def __init__(self, *, execution_id: str) -> None:
        self.execution_id = execution_id
        super().__init__(execution_id)

    @override
    def __str__(self) -> str:
        return f"execution not found: {self.execution_id}"


class UnknownDatasetError(AppDatabaseError, KeyError):
    def __init__(self, *, dataset_id: str) -> None:
        self.dataset_id = dataset_id
        super().__init__(dataset_id)

    @override
    def __str__(self) -> str:
        return f"dataset not found: {self.dataset_id}"


class UnknownDatasetCaseError(AppDatabaseError, KeyError):
    def __init__(self, *, dataset_id: str, case_id: str) -> None:
        self.dataset_id = dataset_id
        self.case_id = case_id
        super().__init__(case_id)

    @override
    def __str__(self) -> str:
        return f"case {self.case_id} not found in dataset {self.dataset_id}"


class UnknownExperimentError(AppDatabaseError, KeyError):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(experiment_id)

    @override
    def __str__(self) -> str:
        return f"experiment not found: {self.experiment_id}"
