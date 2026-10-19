from collections.abc import Sequence

from typing_extensions import override


class DatasetError(Exception):
    pass


class DatasetCaseLimitError(DatasetError):
    def __init__(self, *, dataset_id: str, maximum_cases: int) -> None:
        super().__init__(f"dataset {dataset_id} already has the maximum of {maximum_cases} cases")
        self.dataset_id = dataset_id
        self.maximum_cases = maximum_cases


class DatasetNotAssignedError(DatasetError):
    def __init__(self, *, dataset_id: str, knowledge_base_id: str) -> None:
        super().__init__(
            f"dataset {dataset_id} is not assigned to knowledge base {knowledge_base_id}"
        )
        self.dataset_id = dataset_id
        self.knowledge_base_id = knowledge_base_id


class EmptyDatasetSelectionError(DatasetError):
    def __init__(self, *, dataset_id: str) -> None:
        super().__init__(f"dataset {dataset_id} has no cases to run")
        self.dataset_id = dataset_id


class UnknownExperimentCasesError(DatasetError, KeyError):
    def __init__(self, *, dataset_id: str, case_ids: Sequence[str]) -> None:
        self.dataset_id = dataset_id
        self.case_ids = tuple(case_ids)
        super().__init__(dataset_id)

    @override
    def __str__(self) -> str:
        return f"unknown cases in dataset {self.dataset_id}: {', '.join(self.case_ids)}"
