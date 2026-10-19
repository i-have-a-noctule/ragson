from collections.abc import Sequence

from typing_extensions import override


class UnknownEvaluationCaseError(KeyError):
    def __init__(self, *, dataset_id: str, case_ids: Sequence[str]) -> None:
        self.dataset_id = dataset_id
        self.case_ids = tuple(case_ids)
        super().__init__(dataset_id)

    @override
    def __str__(self) -> str:
        return f"unknown cases in dataset {self.dataset_id}: {', '.join(self.case_ids)}"
