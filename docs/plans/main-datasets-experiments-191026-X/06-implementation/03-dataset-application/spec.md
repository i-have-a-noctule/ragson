# Dataset Application Domain Implementation

## Overview

The new `rag_server.application.datasets` package holds the dataset use cases:
- CRUD, KB assignment, case CRUD, import/export (`DatasetService`)
- insert-only seeding (`seed_datasets`)
- the case selection that experiments consume (`select_experiment_cases`, `evaluation_case`)

## Files to Modify/Create

`SRV = apps/server/src/rag_server`

- `SRV/application/datasets/__init__.py` (new, empty)
- `SRV/application/datasets/schemas.py` (new): `DatasetCaseDraft`, `DatasetCasePatch`, `DatasetDraft`, `DatasetPatch`, `KnowledgeBaseAssignment`.
- `SRV/application/datasets/errors.py` (new): `DatasetError`, `DatasetCaseLimitError`, `DatasetNotAssignedError`, `EmptyDatasetSelectionError`, `UnknownExperimentCasesError`.
- `SRV/application/datasets/service.py` (new): `DatasetService`, `seed_datasets`, `dataset_from_file`, `dataset_file_of`, `select_experiment_cases`, `evaluation_case`.
- `SRV/application/knowledge_bases/service.py`: Add `existing_concept_paths`.
- `SRV/composition.py::_prepare_infrastructure`: Call `seed_datasets`; the log event becomes `datasets_seeded`.
- `SRV/application/infrastructure/switching.py::activate_database`: Call `seed_datasets`; the events become `datasets_seeded` / `datasets_seed_failed`. Delete the `seed_evaluation_datasets` import.

## Implementation Guidelines

### `schemas.py`

```python
from typing import Self

from pydantic import Field, model_validator

from rag_sdk.core.schemas import FrozenModel
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_CATEGORY_LENGTH,
    MAXIMUM_DATASET_CASES,
    MAXIMUM_DATASET_DESCRIPTION_LENGTH,
    MAXIMUM_DATASET_NAME_LENGTH,
)

NON_CLEARABLE_CASE_FIELDS = frozenset({"question", "expected_answer", "expected_source_paths"})


class DatasetCaseDraft(FrozenModel):
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()


class DatasetCasePatch(FrozenModel):
    question: str | None = Field(default=None, min_length=1)
    expected_answer: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] | None = None

    @model_validator(mode="after")
    def _only_category_can_be_cleared(self) -> Self:
        cleared_field_names = {
            field_name
            for field_name, field_value in self.model_dump(exclude_unset=True).items()
            if field_value is None
        }
        if cleared_field_names & NON_CLEARABLE_CASE_FIELDS:
            raise ValueError("only category can be cleared with null")
        return self


class DatasetDraft(FrozenModel):
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetCaseDraft, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)


class DatasetPatch(FrozenModel):
    name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str | None = Field(default=None, max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)


class KnowledgeBaseAssignment(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
```

The validator rejects a patch that clears a required field. FastAPI returns 422 before the service runs, so the later merge into `DatasetCase` cannot fail.

### `errors.py`

```python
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
```

### `service.py`

```python
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from rag_sdk.evaluation.schemas import EvaluationCase
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_server.application.datasets.errors import (
    DatasetCaseLimitError,
    DatasetNotAssignedError,
    EmptyDatasetSelectionError,
    UnknownExperimentCasesError,
)
from rag_server.application.datasets.schemas import (
    DatasetCaseDraft,
    DatasetCasePatch,
    DatasetDraft,
    DatasetPatch,
    KnowledgeBaseAssignment,
)
from rag_server.application.knowledge_bases.registry import available_knowledge_bases
from rag_server.application.knowledge_bases.service import existing_concept_paths
from rag_server.infrastructure.app_database.base import DatasetStore
from rag_server.infrastructure.app_database.errors import UnknownDatasetCaseError
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_DATASET_CASES,
    Dataset,
    DatasetCase,
    DatasetSource,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.datasets.dataset_files import read_dataset_files
from rag_server.infrastructure.datasets.schemas import DatasetFile, DatasetFileCase
from rag_server.logging_config import get_logger

USER_DATASET_SOURCE: DatasetSource = "user"
SEED_DATASET_SOURCE: DatasetSource = "seed"

logger = get_logger(__name__)


def _new_identifier() -> str:
    return uuid4().hex


def _case_from_draft(draft: DatasetCaseDraft, *, case_id: str) -> DatasetCase:
    return DatasetCase(
        case_id=case_id,
        question=draft.question,
        expected_answer=draft.expected_answer,
        category=draft.category,
        expected_source_paths=draft.expected_source_paths,
    )


def _case_from_file(file_case: DatasetFileCase) -> DatasetCase:
    return DatasetCase(
        case_id=file_case.case_id or _new_identifier(),
        question=file_case.question,
        expected_answer=file_case.expected_answer,
        category=file_case.category,
        expected_source_paths=file_case.expected_source_paths,
    )


def dataset_from_file(
    dataset_file: DatasetFile, *, dataset_id: str, source: DatasetSource, recorded_at: datetime
) -> Dataset:
    return Dataset(
        dataset_id=dataset_id,
        name=dataset_file.name,
        description=dataset_file.description,
        source=source,
        knowledge_base_ids=dataset_file.knowledge_base_ids,
        cases=tuple(_case_from_file(file_case) for file_case in dataset_file.cases),
        created_at=recorded_at,
        updated_at=recorded_at,
    )


def dataset_file_of(dataset: Dataset) -> DatasetFile:
    return DatasetFile(
        dataset_id=dataset.dataset_id,
        name=dataset.name,
        description=dataset.description,
        knowledge_base_ids=dataset.knowledge_base_ids,
        cases=tuple(
            DatasetFileCase(
                case_id=case.case_id,
                question=case.question,
                expected_answer=case.expected_answer,
                category=case.category,
                expected_source_paths=case.expected_source_paths,
            )
            for case in dataset.cases
        ),
    )


def _case_of(dataset: Dataset, case_id: str) -> DatasetCase:
    matching_case = next((case for case in dataset.cases if case.case_id == case_id), None)
    if matching_case is None:
        raise UnknownDatasetCaseError(dataset_id=dataset.dataset_id, case_id=case_id)
    return matching_case


class DatasetService:
    def __init__(self, *, store: DatasetStore, knowledge_bases_directory: Path) -> None:
        self._store = store
        self._knowledge_bases_directory = knowledge_bases_directory

    def list_datasets(self, query: DatasetSummaryQuery) -> tuple[DatasetSummary, ...]:
        return self._store.list_summaries(query)

    def get_dataset(self, dataset_id: str) -> Dataset:
        return self._store.get(dataset_id)

    def create_dataset(self, draft: DatasetDraft) -> Dataset:
        self._ensure_knowledge_bases_exist(draft.knowledge_base_ids)
        created_at = datetime.now(UTC)
        dataset = Dataset(
            dataset_id=_new_identifier(),
            name=draft.name,
            description=draft.description,
            source=USER_DATASET_SOURCE,
            knowledge_base_ids=draft.knowledge_base_ids,
            cases=tuple(
                _case_from_draft(case_draft, case_id=_new_identifier())
                for case_draft in draft.cases
            ),
            created_at=created_at,
            updated_at=created_at,
        )
        self._store.save(dataset)
        logger.info(
            "dataset_created", dataset_id=dataset.dataset_id, case_count=len(dataset.cases)
        )
        return dataset

    def import_dataset(self, dataset_file: DatasetFile) -> Dataset:
        self._ensure_knowledge_bases_exist(dataset_file.knowledge_base_ids)
        dataset = dataset_from_file(
            dataset_file,
            dataset_id=_new_identifier(),
            source=USER_DATASET_SOURCE,
            recorded_at=datetime.now(UTC),
        )
        self._store.save(dataset)
        logger.info(
            "dataset_imported", dataset_id=dataset.dataset_id, case_count=len(dataset.cases)
        )
        return dataset

    def export_dataset(self, dataset_id: str) -> DatasetFile:
        return dataset_file_of(self._store.get(dataset_id))

    def update_dataset(self, dataset_id: str, patch: DatasetPatch) -> Dataset:
        dataset = self._store.get(dataset_id)
        updated_dataset = Dataset.model_validate(
            {
                **dataset.model_dump(),
                **patch.model_dump(exclude_none=True),
                "updated_at": datetime.now(UTC),
            }
        )
        self._store.save(updated_dataset)
        logger.info("dataset_updated", dataset_id=dataset_id)
        return updated_dataset

    def delete_dataset(self, dataset_id: str) -> None:
        self._store.delete(dataset_id)
        logger.info("dataset_deleted", dataset_id=dataset_id)

    def assign_knowledge_bases(
        self, dataset_id: str, assignment: KnowledgeBaseAssignment
    ) -> Dataset:
        self._ensure_knowledge_bases_exist(assignment.knowledge_base_ids)
        dataset = self._store.get(dataset_id)
        assigned_dataset = Dataset.model_validate(
            {
                **dataset.model_dump(),
                "knowledge_base_ids": assignment.knowledge_base_ids,
                "updated_at": datetime.now(UTC),
            }
        )
        self._store.save(assigned_dataset)
        logger.info(
            "dataset_knowledge_bases_assigned",
            dataset_id=dataset_id,
            knowledge_base_ids=list(assigned_dataset.knowledge_base_ids),
        )
        return assigned_dataset

    def add_case(self, dataset_id: str, draft: DatasetCaseDraft) -> DatasetCase:
        dataset = self._store.get(dataset_id)
        has_reached_case_limit = len(dataset.cases) >= MAXIMUM_DATASET_CASES
        if has_reached_case_limit:
            raise DatasetCaseLimitError(dataset_id=dataset_id, maximum_cases=MAXIMUM_DATASET_CASES)
        added_case = _case_from_draft(draft, case_id=_new_identifier())
        self._store.save_case(dataset_id, added_case, updated_at=datetime.now(UTC))
        logger.info("dataset_case_added", dataset_id=dataset_id, case_id=added_case.case_id)
        return added_case

    def update_case(self, dataset_id: str, case_id: str, patch: DatasetCasePatch) -> DatasetCase:
        current_case = _case_of(self._store.get(dataset_id), case_id)
        updated_case = DatasetCase.model_validate(
            {**current_case.model_dump(), **patch.model_dump(exclude_unset=True)}
        )
        self._store.save_case(dataset_id, updated_case, updated_at=datetime.now(UTC))
        logger.info("dataset_case_updated", dataset_id=dataset_id, case_id=case_id)
        return updated_case

    def delete_case(self, dataset_id: str, case_id: str) -> None:
        self._store.delete_case(dataset_id, case_id, updated_at=datetime.now(UTC))
        logger.info("dataset_case_deleted", dataset_id=dataset_id, case_id=case_id)

    def _ensure_knowledge_bases_exist(self, knowledge_base_ids: Sequence[str]) -> None:
        known_knowledge_base_ids = set(available_knowledge_bases(self._knowledge_bases_directory))
        unknown_knowledge_base_id = next(
            (
                knowledge_base_id
                for knowledge_base_id in knowledge_base_ids
                if knowledge_base_id not in known_knowledge_base_ids
            ),
            None,
        )
        if unknown_knowledge_base_id is not None:
            raise UnknownKnowledgeBaseError(knowledge_base_id=unknown_knowledge_base_id)


def seed_datasets(store: DatasetStore, datasets_directory: Path) -> int:
    seeded_count = 0
    for dataset_file in read_dataset_files(datasets_directory):
        if dataset_file.dataset_id is None:
            logger.warning(
                "dataset_seed_file_skipped", name=dataset_file.name, reason="missing_dataset_id"
            )
            continue
        if store.contains(dataset_file.dataset_id):
            continue
        store.save(
            dataset_from_file(
                dataset_file,
                dataset_id=dataset_file.dataset_id,
                source=SEED_DATASET_SOURCE,
                recorded_at=datetime.now(UTC),
            )
        )
        seeded_count += 1
    return seeded_count


def _cases_by_ids(dataset: Dataset, case_ids: Sequence[str] | None) -> tuple[DatasetCase, ...]:
    if case_ids is None:
        return dataset.cases
    cases_by_id = {case.case_id: case for case in dataset.cases}
    unknown_case_ids = [case_id for case_id in case_ids if case_id not in cases_by_id]
    if unknown_case_ids:
        raise UnknownExperimentCasesError(dataset_id=dataset.dataset_id, case_ids=unknown_case_ids)
    return tuple(cases_by_id[case_id] for case_id in case_ids)


def select_experiment_cases(
    dataset: Dataset,
    *,
    knowledge_base_id: str,
    case_ids: Sequence[str] | None,
    knowledge_base_root: Path,
) -> tuple[DatasetCase, ...]:
    if knowledge_base_id not in dataset.knowledge_base_ids:
        raise DatasetNotAssignedError(
            dataset_id=dataset.dataset_id, knowledge_base_id=knowledge_base_id
        )
    selected_cases = _cases_by_ids(dataset, case_ids)
    if not selected_cases:
        raise EmptyDatasetSelectionError(dataset_id=dataset.dataset_id)
    return tuple(
        case.model_copy(
            update={
                "expected_source_paths": existing_concept_paths(
                    knowledge_base_root, case.expected_source_paths
                )
            }
        )
        for case in selected_cases
    )


def evaluation_case(case: DatasetCase) -> EvaluationCase:
    return EvaluationCase(
        case_id=case.case_id,
        question=case.question,
        expected_answer=case.expected_answer,
        expected_source_paths=case.expected_source_paths,
    )
```

Notes:
- `update_dataset` uses `exclude_none=True`. `name` and `description` cannot be cleared to null, and `null` means "unchanged".
- `update_case` uses `exclude_unset=True`, so an explicit `"category": null` clears the category.
- `model_copy(update=...)` in `select_experiment_cases` skips validation on purpose. The new tuple is a subset of an already-valid tuple.

### `SRV/application/knowledge_bases/service.py`

Add this function (and `from pathlib import Path` if it is not imported):

```python
def existing_concept_paths(
    knowledge_base_root: Path, concept_paths: Sequence[str]
) -> tuple[str, ...]:
    return tuple(
        concept_path
        for concept_path in concept_paths
        if (knowledge_base_root / concept_path).is_file()
    )
```

### `SRV/composition.py::_prepare_infrastructure`

```python
from rag_server.application.datasets.service import seed_datasets
...
    seeded_datasets = seed_datasets(
        overridden_provider(app, get_app_database)().datasets,
        settings.evaluation_datasets_directory,
    )
    logger.info("datasets_seeded", count=seeded_datasets)
```

Remove the `seed_evaluation_datasets` import. Keep the `Settings.evaluation_datasets_directory` name, because it is the env/config contract.

### `SRV/application/infrastructure/switching.py::activate_database`

```python
from rag_server.application.datasets.service import seed_datasets
from rag_server.application.infrastructure.app_data import copy_app_data
...
    try:
        seeded_datasets = seed_datasets(
            factory.app_database(current_key).datasets, datasets_directory
        )
    except DATABASE_COPY_FAILURES:
        logger.exception("datasets_seed_failed", target=current_key.connection_id)
        return
    logger.info("datasets_seeded", count=seeded_datasets, target=current_key.connection_id)
```

## Dependencies

- Module 01: `DatasetStore`, `Dataset`, `DatasetCase`, `DatasetSummary`, `DatasetSummaryQuery`, `DatasetSource`, `MAXIMUM_*`, `UnknownDatasetCaseError`.
- Module 02: `DatasetFile`, `DatasetFileCase`, `read_dataset_files`.
- Existing: `rag_server.application.knowledge_bases.registry.available_knowledge_bases(directory) -> list[str]` and `rag_sdk.knowledge.errors.UnknownKnowledgeBaseError(*, knowledge_base_id)`.

## Integration Notes

- Module 04 maps the service errors:
  - `UnknownDatasetError` / `UnknownDatasetCaseError` → 404
  - `DatasetCaseLimitError` → 409
  - `UnknownKnowledgeBaseError` → 422
  - `AppDatabaseOperationError` → 503
- Module 05 calls `select_experiment_cases(dataset, knowledge_base_id=request.knowledge_base_id, case_ids=request.case_ids, knowledge_base_root=settings.knowledge_bases_directory / request.knowledge_base_id)` and `evaluation_case(case)`. It maps:
  - `DatasetNotAssignedError` / `EmptyDatasetSelectionError` → 409
  - `UnknownExperimentCasesError` → 400
