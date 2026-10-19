# Dataset Files & Database Copy Implementation

## Overview

Define `DatasetFile` as the one JSON format for seed files, import and export. Make `read_dataset_files` return it. Make `copy_app_data` copy datasets, history **and experiments**, and return a typed `AppDataCopyCounts`.

## Files to Modify/Create

`SRV = apps/server/src/rag_server`

- `SRV/infrastructure/datasets/schemas.py` (new): Exports `DatasetFileCase` and `DatasetFile`.
- `SRV/infrastructure/datasets/dataset_files.py`: `read_dataset_files(datasets_directory) -> list[DatasetFile]`. The log event becomes `dataset_file_skipped`.
- `evaluation_datasets/noctule_corp.json`: Rewrite the top-level keys to the `DatasetFile` shape. The cases stay unchanged.
- `SRV/application/infrastructure/schemas.py`: Add `AppDataCopyCounts`. Add `experiments_copied: int = 0` to `DatabaseCopyStatus` (after `datasets_copied`).
- `SRV/application/infrastructure/app_data.py`: Delete `seed_evaluation_datasets` (module 03 adds `seed_datasets`). Rewrite `copy_app_data`.
- `SRV/application/infrastructure/registry.py`: `DatabaseCopyTracker.finish(self, counts: AppDataCopyCounts) -> None`.
- `SRV/application/infrastructure/switching.py`: Change `_copy_previous_database` to use `AppDataCopyCounts`. The seeding import change is in module 03.

## Implementation Guidelines

### `SRV/infrastructure/datasets/schemas.py` (new)

```python
from typing import Self

from pydantic import Field, model_validator

from rag_sdk.core.schemas import FrozenModel
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_CASE_ID_LENGTH,
    MAXIMUM_CATEGORY_LENGTH,
    MAXIMUM_DATASET_CASES,
    MAXIMUM_DATASET_DESCRIPTION_LENGTH,
    MAXIMUM_DATASET_NAME_LENGTH,
)


class DatasetFileCase(FrozenModel):
    case_id: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()


class DatasetFile(FrozenModel):
    dataset_id: str | None = Field(default=None, min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetFileCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)

    @model_validator(mode="after")
    def _declared_case_ids_are_unique(self) -> Self:
        declared_case_ids = [case.case_id for case in self.cases if case.case_id is not None]
        has_duplicate_case_ids = len(declared_case_ids) != len(set(declared_case_ids))
        if has_duplicate_case_ids:
            raise ValueError("case ids must be unique within a dataset file")
        return self
```

### `SRV/infrastructure/datasets/dataset_files.py`

```python
from pathlib import Path

from pydantic import ValidationError

from rag_server.infrastructure.datasets.schemas import DatasetFile
from rag_server.logging_config import get_logger

DATASET_FILE_SUFFIX = ".json"

logger = get_logger(__name__)


def read_dataset_files(datasets_directory: Path) -> list[DatasetFile]:
    if not datasets_directory.is_dir():
        return []
    readable_dataset_files: list[DatasetFile] = []
    for dataset_path in sorted(datasets_directory.glob(f"*{DATASET_FILE_SUFFIX}")):
        try:
            readable_dataset_files.append(
                DatasetFile.model_validate_json(dataset_path.read_text(encoding="utf-8"))
            )
        except (OSError, ValidationError) as error:
            logger.warning("dataset_file_skipped", path=str(dataset_path), error=str(error))
    return readable_dataset_files
```

### `evaluation_datasets/noctule_corp.json`

Run this once from the repo root. The result must keep the 27 cases byte-for-byte:

```bash
jq '{dataset_id, name: "Noctule Corp benchmark", description: "Questions about the fictional Noctule Corp knowledge base, with expected answers and the source documents that hold them.", knowledge_base_ids: [.knowledge_base_id], cases}' evaluation_datasets/noctule_corp.json > /tmp/noctule_corp.json && mv /tmp/noctule_corp.json evaluation_datasets/noctule_corp.json
```

The expected top-level shape is `{"dataset_id": "noctule_corp", "name": …, "description": …, "knowledge_base_ids": ["noctule_corp"], "cases": [...]}`. There must be no `knowledge_base_id` key, because `extra="forbid"` rejects it.

### `SRV/application/infrastructure/schemas.py`

```python
class AppDataCopyCounts(FrozenModel):
    executions_copied: int = 0
    datasets_copied: int = 0
    experiments_copied: int = 0


class DatabaseCopyStatus(FrozenModel):
    source_connection_id: str
    target_connection_id: str
    state: DatabaseCopyState
    executions_copied: int = 0
    datasets_copied: int = 0
    experiments_copied: int = 0
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None
```

### `SRV/application/infrastructure/app_data.py` (full rewrite)

```python
from collections.abc import Callable, Iterator
from typing import TypeVar

from rag_server.application.infrastructure.schemas import AppDataCopyCounts
from rag_server.infrastructure.app_database.base import AppDatabase

CopiedRecord = TypeVar("CopiedRecord")


def _copy_all(records: Iterator[CopiedRecord], save: Callable[[CopiedRecord], None]) -> int:
    copied_count = 0
    for record in records:
        save(record)
        copied_count += 1
    return copied_count


def copy_app_data(source: AppDatabase, target: AppDatabase) -> AppDataCopyCounts:
    return AppDataCopyCounts(
        executions_copied=_copy_all(source.history.iter_all(), target.history.save),
        datasets_copied=_copy_all(source.datasets.iter_all(), target.datasets.save),
        experiments_copied=_copy_all(source.experiments.iter_all(), target.experiments.save),
    )
```

The project targets Python ≥ 3.11. Use `TypeVar`, not PEP 695 syntax.

### `SRV/application/infrastructure/registry.py`

```python
    def finish(self, counts: AppDataCopyCounts) -> None:
        with self._lock:
            if self._latest is None:
                return
            self._latest = self._latest.model_copy(
                update={
                    "state": "succeeded",
                    "executions_copied": counts.executions_copied,
                    "datasets_copied": counts.datasets_copied,
                    "experiments_copied": counts.experiments_copied,
                    "finished_at": datetime.now(UTC),
                }
            )
```

### `SRV/application/infrastructure/switching.py::_copy_previous_database`

```python
    try:
        copy_counts = copy_app_data(
            factory.app_database(previous_key), factory.app_database(current_key)
        )
    except DATABASE_COPY_FAILURES as error:
        ...unchanged...
        return
    tracker.finish(copy_counts)
    logger.info(
        "database_copy_finished",
        executions=copy_counts.executions_copied,
        datasets=copy_counts.datasets_copied,
        experiments=copy_counts.experiments_copied,
    )
```

## Dependencies

- Module 01 (`MAXIMUM_*` constants, `DatasetStore.iter_all/save`).
- `jq`, for the one-off seed file rewrite. If it is missing, edit the 3 top-level keys by hand.

## Integration Notes

- Module 03 `seed_datasets` and `DatasetService.import_dataset/export_dataset` consume `DatasetFile`.
- Module 04 uses `DatasetFile` as the body of `POST /datasets/import` and as the `response_model` of `GET /datasets/{id}/export`.
- The web `DatabaseCopyStatus` type gets `experiments_copied: number` in module 07.
