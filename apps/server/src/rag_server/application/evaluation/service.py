from collections.abc import Sequence

from rag_sdk.evaluation.schemas import EvaluationCase, EvaluationDataset
from rag_server.application.evaluation.errors import UnknownEvaluationCaseError


def select_cases(
    dataset: EvaluationDataset, case_ids: Sequence[str] | None
) -> tuple[EvaluationCase, ...]:
    if case_ids is None:
        return dataset.cases
    cases_by_id = {case.case_id: case for case in dataset.cases}
    unknown_case_ids = [case_id for case_id in case_ids if case_id not in cases_by_id]
    if unknown_case_ids:
        raise UnknownEvaluationCaseError(dataset_id=dataset.dataset_id, case_ids=unknown_case_ids)
    return tuple(cases_by_id[case_id] for case_id in case_ids)
