# Dataset Persistence Implementation

## Overview

Replace `EvaluationDatasetStore` with a `DatasetStore` port that stores datasets with cases and many-to-many knowledge-base assignments. It works on SQLite, Postgres (shared SQL adapter) and MongoDB. The legacy `evaluation_datasets` data moves to the new layout once, at construction time.

## Files to Modify/Create

`AD = apps/server/src/rag_server/infrastructure/app_database`

- `AD/schemas.py`: Add the limit constants, `DatasetSource`, `DatasetCase`, `Dataset`, `DatasetSummary`, `DatasetSummaryQuery` and `LegacyEvaluationDataset`. Add `dataset_name` and `knowledge_base_id` (nullable) to `ExperimentSummary`.
- `AD/errors.py`: Rename `UnknownEvaluationDatasetError` → `UnknownDatasetError` (message `dataset not found: …`). Add `UnknownDatasetCaseError`.
- `AD/base.py`: Delete `EvaluationDatasetStore`. Add `DatasetStore`. Change `AppDatabase.datasets -> DatasetStore`.
- `AD/legacy_datasets.py` (new): Exports `dataset_from_legacy(legacy, *, recorded_at) -> Dataset`.
- `AD/sql/tables.py`: Delete `EVALUATION_DATASETS` from `METADATA`. Add `DATASETS`, `DATASET_CASES` and `DATASET_KNOWLEDGE_BASES`. Add 2 columns to `EXPERIMENTS`. Add `LEGACY_METADATA` + `LEGACY_EVALUATION_DATASETS`.
- `AD/sql/datasets.py`: Replace `SqlEvaluationDatasetStore` with `SqlDatasetStore`. Export `write_dataset(connection, dataset)`.
- `AD/sql/migrations.py` (new): Exports `migrate_sql_app_database(engine) -> None`.
- `AD/sql/app_database.py`: Use `SqlDatasetStore`; call `migrate_sql_app_database` after `create_all` in the same `try`.
- `AD/mongo/datasets.py`: Replace `MongoEvaluationDatasetStore` with `MongoDatasetStore`. Export `dataset_document(dataset)`.
- `AD/mongo/migrations.py` (new): Exports `migrate_mongo_app_database(database, *, datasets_collection) -> None`.
- `AD/mongo/app_database.py`: `DATASETS_COLLECTION = "datasets"` replaces `EVALUATION_DATASETS_COLLECTION`. Build the dataset store and run the migration inside the existing `try/except PyMongoError`.

## Implementation Guidelines

### `AD/schemas.py`

Add these imports: `from typing import Literal, Self` and `from pydantic import Field, field_validator, model_validator`. Then add:

```python
MAXIMUM_DATASET_CASES = 1000
MAXIMUM_DATASET_NAME_LENGTH = 120
MAXIMUM_DATASET_DESCRIPTION_LENGTH = 2000
MAXIMUM_CATEGORY_LENGTH = 80
MAXIMUM_CASE_ID_LENGTH = 64
MAXIMUM_DATASET_PAGE_SIZE = 200

DatasetSource = Literal["user", "seed"]


class DatasetCase(FrozenModel):
    case_id: str = Field(min_length=1, max_length=MAXIMUM_CASE_ID_LENGTH)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_CATEGORY_LENGTH)
    expected_source_paths: tuple[str, ...] = ()


class Dataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    name: str = Field(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)
    description: str = Field(default="", max_length=MAXIMUM_DATASET_DESCRIPTION_LENGTH)
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...] = ()
    cases: tuple[DatasetCase, ...] = Field(default=(), max_length=MAXIMUM_DATASET_CASES)
    created_at: datetime
    updated_at: datetime

    @field_validator("knowledge_base_ids")
    @classmethod
    def _sorted_unique_knowledge_base_ids(cls, knowledge_base_ids: tuple[str, ...]) -> tuple[str, ...]:
        return tuple(sorted(set(knowledge_base_ids)))

    @model_validator(mode="after")
    def _case_ids_are_unique(self) -> Self:
        case_ids = [case.case_id for case in self.cases]
        has_duplicate_case_ids = len(case_ids) != len(set(case_ids))
        if has_duplicate_case_ids:
            raise ValueError("case ids must be unique within a dataset")
        return self


class DatasetSummary(FrozenModel):
    dataset_id: str
    name: str
    description: str
    source: DatasetSource
    knowledge_base_ids: tuple[str, ...]
    case_count: int = Field(ge=0)
    created_at: datetime
    updated_at: datetime


class DatasetSummaryQuery(FrozenModel):
    knowledge_base_id: str | None = None
    limit: int = Field(default=MAXIMUM_DATASET_PAGE_SIZE, gt=0, le=MAXIMUM_DATASET_PAGE_SIZE)


class LegacyEvaluationDataset(FrozenModel):
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    cases: tuple[DatasetCase, ...]
```

`ExperimentSummary` gets 2 fields (keep the other fields and their order):

```python
class ExperimentSummary(FrozenModel):
    experiment_id: str
    name: str
    dataset_id: str
    dataset_name: str | None = None
    knowledge_base_id: str | None = None
    strategies: tuple[StrategyName, ...]
    status: ExperimentStatus
    created_at: datetime
    finished_at: datetime | None = None
```

### `AD/errors.py`

```python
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
```

### `AD/base.py`

Delete `EvaluationDatasetStore` and the `EvaluationDataset` import. Import `datetime`, `Dataset`, `DatasetCase`, `DatasetSummary`, `DatasetSummaryQuery`, `UnknownDatasetError` and `UnknownDatasetCaseError`.

```python
class DatasetStore(AppDatabaseRepository, ABC):
    @final
    def save(self, dataset: Dataset) -> None:
        with self._operation_errors_wrapped("save_dataset"):
            self._save(dataset)

    @final
    def get(self, dataset_id: str) -> Dataset:
        with self._operation_errors_wrapped("get_dataset"):
            dataset = self._get(dataset_id)
        if dataset is None:
            raise UnknownDatasetError(dataset_id=dataset_id)
        return dataset

    @final
    def contains(self, dataset_id: str) -> bool:
        with self._operation_errors_wrapped("contains_dataset"):
            return self._contains(dataset_id)

    @final
    def list_summaries(self, query: DatasetSummaryQuery) -> tuple[DatasetSummary, ...]:
        with self._operation_errors_wrapped("list_datasets"):
            return tuple(self._list_summaries(query))

    @final
    def delete(self, dataset_id: str) -> None:
        with self._operation_errors_wrapped("delete_dataset"):
            was_deleted = self._delete(dataset_id)
        if not was_deleted:
            raise UnknownDatasetError(dataset_id=dataset_id)

    @final
    def save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("save_dataset_case"):
            was_saved = self._save_case(dataset_id, case, updated_at=updated_at)
        if not was_saved:
            raise UnknownDatasetError(dataset_id=dataset_id)

    @final
    def delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("delete_dataset_case"):
            was_deleted = self._delete_case(dataset_id, case_id, updated_at=updated_at)
            dataset_exists = was_deleted or self._contains(dataset_id)
        if not dataset_exists:
            raise UnknownDatasetError(dataset_id=dataset_id)
        if not was_deleted:
            raise UnknownDatasetCaseError(dataset_id=dataset_id, case_id=case_id)

    @final
    def iter_all(self) -> Iterator[Dataset]:
        datasets = self._iter_all()
        while True:
            with self._operation_errors_wrapped("iter_datasets"):
                dataset = next(datasets, None)
            if dataset is None:
                return
            yield dataset

    @abstractmethod
    def _save(self, dataset: Dataset) -> None: ...

    @abstractmethod
    def _get(self, dataset_id: str) -> Dataset | None: ...

    @abstractmethod
    def _contains(self, dataset_id: str) -> bool: ...

    @abstractmethod
    def _list_summaries(self, query: DatasetSummaryQuery) -> Sequence[DatasetSummary]: ...

    @abstractmethod
    def _delete(self, dataset_id: str) -> bool: ...

    @abstractmethod
    def _save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[Dataset]: ...
```

Hook contract:
- `_save_case` upserts the case. An existing `case_id` keeps its position; a new case goes last. It also sets the dataset `updated_at`. It returns `False` only when the dataset does not exist.
- `_delete_case` returns `True` only when a case row was removed. If so, it also sets `updated_at`.

`AppDatabase.datasets` becomes `def datasets(self) -> DatasetStore: ...`.

### `AD/legacy_datasets.py` (new)

```python
from datetime import datetime

from rag_server.infrastructure.app_database.schemas import Dataset, LegacyEvaluationDataset

LEGACY_DATASET_SOURCE = "seed"


def dataset_from_legacy(legacy: LegacyEvaluationDataset, *, recorded_at: datetime) -> Dataset:
    return Dataset(
        dataset_id=legacy.dataset_id,
        name=legacy.dataset_id,
        source=LEGACY_DATASET_SOURCE,
        knowledge_base_ids=(legacy.knowledge_base_id,),
        cases=legacy.cases,
        created_at=recorded_at,
        updated_at=recorded_at,
    )
```

### `AD/sql/tables.py`

Add `ForeignKey` to the import. Delete the `EVALUATION_DATASETS` block. Add:

```python
DATASETS = Table(
    "datasets",
    METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("description", Text, nullable=False),
    Column("source", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
    CheckConstraint("source IN ('user', 'seed')", name="datasets_source_check"),
)
Index("datasets_by_name", DATASETS.c.name)

DATASET_CASES = Table(
    "dataset_cases",
    METADATA,
    Column("dataset_id", Text, ForeignKey("datasets.dataset_id"), primary_key=True),
    Column("case_id", Text, primary_key=True),
    Column("position", Integer, nullable=False),
    Column("question", Text, nullable=False),
    Column("expected_answer", Text, nullable=False),
    Column("category", Text),
    Column("expected_source_paths", Text, nullable=False),
)

DATASET_KNOWLEDGE_BASES = Table(
    "dataset_knowledge_bases",
    METADATA,
    Column("dataset_id", Text, ForeignKey("datasets.dataset_id"), primary_key=True),
    Column("knowledge_base_id", Text, primary_key=True),
)
Index(
    "dataset_knowledge_bases_by_knowledge_base", DATASET_KNOWLEDGE_BASES.c.knowledge_base_id
)
```

In `EXPERIMENTS`, add `Column("dataset_name", Text)` and `Column("knowledge_base_id", Text)` after `dataset_id`. At the end of the file, add:

```python
LEGACY_METADATA = MetaData()

LEGACY_EVALUATION_DATASETS = Table(
    "evaluation_datasets",
    LEGACY_METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)
```

### `AD/sql/datasets.py` (full rewrite)

```python
import json
from collections import defaultdict
from collections.abc import Iterator, Sequence
from datetime import datetime

from sqlalchemy import Connection, Engine, RowMapping, delete, func, insert, select, update
from sqlalchemy.exc import SQLAlchemyError
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_server.infrastructure.app_database.base import DatasetStore
from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetCase,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.app_database.sql.tables import (
    DATASET_CASES,
    DATASET_KNOWLEDGE_BASES,
    DATASETS,
)
from rag_server.infrastructure.app_database.sql.upsert import upsert_rows

CASE_COUNT_LABEL = "case_count"
FIRST_CASE_POSITION = 0


def _dataset_row(dataset: Dataset) -> JsonObject:
    return {
        "dataset_id": dataset.dataset_id,
        "name": dataset.name,
        "description": dataset.description,
        "source": dataset.source,
        "created_at": dataset.created_at.isoformat(),
        "updated_at": dataset.updated_at.isoformat(),
    }


def _case_row(dataset_id: str, case: DatasetCase, position: int) -> JsonObject:
    return {
        "dataset_id": dataset_id,
        "case_id": case.case_id,
        "position": position,
        "question": case.question,
        "expected_answer": case.expected_answer,
        "category": case.category,
        "expected_source_paths": json.dumps(case.expected_source_paths),
    }


def _case_from_row(row: RowMapping) -> DatasetCase:
    return DatasetCase(
        case_id=row["case_id"],
        question=row["question"],
        expected_answer=row["expected_answer"],
        category=row["category"],
        expected_source_paths=tuple(json.loads(row["expected_source_paths"])),
    )


def _delete_children(connection: Connection, dataset_id: str) -> None:
    connection.execute(delete(DATASET_CASES).where(DATASET_CASES.c.dataset_id == dataset_id))
    connection.execute(
        delete(DATASET_KNOWLEDGE_BASES).where(DATASET_KNOWLEDGE_BASES.c.dataset_id == dataset_id)
    )


def _touch_dataset(connection: Connection, dataset_id: str, updated_at: datetime) -> bool:
    touched = connection.execute(
        update(DATASETS)
        .where(DATASETS.c.dataset_id == dataset_id)
        .values(updated_at=updated_at.isoformat())
    )
    return touched.rowcount > 0


def _case_position(connection: Connection, dataset_id: str, case_id: str) -> int:
    existing_position = connection.execute(
        select(DATASET_CASES.c.position).where(
            DATASET_CASES.c.dataset_id == dataset_id, DATASET_CASES.c.case_id == case_id
        )
    ).scalar_one_or_none()
    if existing_position is not None:
        return existing_position
    return connection.execute(
        select(
            func.coalesce(func.max(DATASET_CASES.c.position) + 1, FIRST_CASE_POSITION)
        ).where(DATASET_CASES.c.dataset_id == dataset_id)
    ).scalar_one()


def write_dataset(connection: Connection, dataset: Dataset) -> None:
    upsert_rows(connection, DATASETS, [_dataset_row(dataset)])
    _delete_children(connection, dataset.dataset_id)
    if dataset.cases:
        connection.execute(
            insert(DATASET_CASES),
            [
                _case_row(dataset.dataset_id, case, position)
                for position, case in enumerate(dataset.cases)
            ],
        )
    if dataset.knowledge_base_ids:
        connection.execute(
            insert(DATASET_KNOWLEDGE_BASES),
            [
                {"dataset_id": dataset.dataset_id, "knowledge_base_id": knowledge_base_id}
                for knowledge_base_id in dataset.knowledge_base_ids
            ],
        )


class SqlDatasetStore(DatasetStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _save(self, dataset: Dataset) -> None:
        with self._engine.begin() as connection:
            write_dataset(connection, dataset)

    @override
    def _get(self, dataset_id: str) -> Dataset | None:
        with self._engine.connect() as connection:
            dataset_row = (
                connection.execute(select(DATASETS).where(DATASETS.c.dataset_id == dataset_id))
                .mappings()
                .first()
            )
            if dataset_row is None:
                return None
            case_rows = (
                connection.execute(
                    select(DATASET_CASES)
                    .where(DATASET_CASES.c.dataset_id == dataset_id)
                    .order_by(DATASET_CASES.c.position)
                )
                .mappings()
                .all()
            )
            knowledge_base_ids = connection.execute(
                select(DATASET_KNOWLEDGE_BASES.c.knowledge_base_id).where(
                    DATASET_KNOWLEDGE_BASES.c.dataset_id == dataset_id
                )
            ).scalars().all()
        return Dataset.model_validate(
            {
                **dataset_row,
                "knowledge_base_ids": tuple(knowledge_base_ids),
                "cases": tuple(_case_from_row(case_row) for case_row in case_rows),
            }
        )

    @override
    def _contains(self, dataset_id: str) -> bool:
        statement = select(DATASETS.c.dataset_id).where(DATASETS.c.dataset_id == dataset_id)
        with self._engine.connect() as connection:
            return connection.execute(statement).scalar_one_or_none() is not None

    @override
    def _list_summaries(self, query: DatasetSummaryQuery) -> Sequence[DatasetSummary]:
        case_counts = (
            select(DATASET_CASES.c.dataset_id, func.count().label(CASE_COUNT_LABEL))
            .group_by(DATASET_CASES.c.dataset_id)
            .subquery()
        )
        statement = (
            select(DATASETS, func.coalesce(case_counts.c.case_count, 0).label(CASE_COUNT_LABEL))
            .select_from(
                DATASETS.outerjoin(case_counts, case_counts.c.dataset_id == DATASETS.c.dataset_id)
            )
            .order_by(DATASETS.c.name, DATASETS.c.dataset_id)
            .limit(query.limit)
        )
        if query.knowledge_base_id is not None:
            assigned_dataset_ids = select(DATASET_KNOWLEDGE_BASES.c.dataset_id).where(
                DATASET_KNOWLEDGE_BASES.c.knowledge_base_id == query.knowledge_base_id
            )
            statement = statement.where(DATASETS.c.dataset_id.in_(assigned_dataset_ids))
        with self._engine.connect() as connection:
            dataset_rows = connection.execute(statement).mappings().all()
            listed_dataset_ids = [row["dataset_id"] for row in dataset_rows]
            assignment_rows = (
                connection.execute(
                    select(DATASET_KNOWLEDGE_BASES)
                    .where(DATASET_KNOWLEDGE_BASES.c.dataset_id.in_(listed_dataset_ids))
                    .order_by(DATASET_KNOWLEDGE_BASES.c.knowledge_base_id)
                )
                .mappings()
                .all()
            )
        knowledge_base_ids_by_dataset: defaultdict[str, list[str]] = defaultdict(list)
        for assignment_row in assignment_rows:
            knowledge_base_ids_by_dataset[assignment_row["dataset_id"]].append(
                assignment_row["knowledge_base_id"]
            )
        return [
            DatasetSummary.model_validate(
                {
                    **dataset_row,
                    "knowledge_base_ids": tuple(
                        knowledge_base_ids_by_dataset[dataset_row["dataset_id"]]
                    ),
                }
            )
            for dataset_row in dataset_rows
        ]

    @override
    def _delete(self, dataset_id: str) -> bool:
        with self._engine.begin() as connection:
            _delete_children(connection, dataset_id)
            deleted = connection.execute(
                delete(DATASETS).where(DATASETS.c.dataset_id == dataset_id)
            )
        return deleted.rowcount > 0

    @override
    def _save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            if not _touch_dataset(connection, dataset_id, updated_at):
                return False
            position = _case_position(connection, dataset_id, case.case_id)
            upsert_rows(connection, DATASET_CASES, [_case_row(dataset_id, case, position)])
        return True

    @override
    def _delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> bool:
        with self._engine.begin() as connection:
            deleted = connection.execute(
                delete(DATASET_CASES).where(
                    DATASET_CASES.c.dataset_id == dataset_id, DATASET_CASES.c.case_id == case_id
                )
            )
            if deleted.rowcount == 0:
                return False
            _touch_dataset(connection, dataset_id, updated_at)
        return True

    @override
    def _iter_all(self) -> Iterator[Dataset]:
        with self._engine.connect() as connection:
            dataset_ids = list(
                connection.execute(
                    select(DATASETS.c.dataset_id).order_by(DATASETS.c.dataset_id)
                ).scalars()
            )
        for dataset_id in dataset_ids:
            dataset = self._get(dataset_id)
            if dataset is not None:
                yield dataset
```

The `**dataset_row` spread gives `created_at` / `updated_at` as ISO strings. Pydantic parses them. `_iter_all` reads one dataset per query on purpose (see 05-risks). An empty `.in_([])` is valid SQLAlchemy and returns no rows.

### `AD/sql/migrations.py` (new)

```python
from datetime import datetime

from pydantic import ValidationError
from sqlalchemy import Connection, Engine, inspect, select, text

from rag_server.infrastructure.app_database.legacy_datasets import dataset_from_legacy
from rag_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from rag_server.infrastructure.app_database.sql.datasets import write_dataset
from rag_server.infrastructure.app_database.sql.tables import (
    DATASETS,
    EXPERIMENTS,
    LEGACY_EVALUATION_DATASETS,
)
from rag_server.logging_config import get_logger

EXPERIMENT_COLUMNS_ADDED_LATER = ("dataset_name", "knowledge_base_id")

logger = get_logger(__name__)


def migrate_sql_app_database(engine: Engine) -> None:
    with engine.begin() as connection:
        _add_missing_experiment_columns(connection)
        migrated_dataset_count = _migrate_legacy_evaluation_datasets(connection)
    if migrated_dataset_count:
        logger.info("legacy_evaluation_datasets_migrated", count=migrated_dataset_count)


def _add_missing_experiment_columns(connection: Connection) -> None:
    existing_column_names = {
        column["name"] for column in inspect(connection).get_columns(EXPERIMENTS.name)
    }
    for column_name in EXPERIMENT_COLUMNS_ADDED_LATER:
        if column_name not in existing_column_names:
            connection.execute(
                text(f"ALTER TABLE {EXPERIMENTS.name} ADD COLUMN {column_name} TEXT")
            )


def _legacy_dataset_or_none(payload: str) -> LegacyEvaluationDataset | None:
    try:
        return LegacyEvaluationDataset.model_validate_json(payload)
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def _migrate_legacy_evaluation_datasets(connection: Connection) -> int:
    if not inspect(connection).has_table(LEGACY_EVALUATION_DATASETS.name):
        return 0
    stored_dataset_ids = set(connection.execute(select(DATASETS.c.dataset_id)).scalars())
    migrated_dataset_count = 0
    for legacy_row in connection.execute(select(LEGACY_EVALUATION_DATASETS)).mappings().all():
        legacy_dataset = _legacy_dataset_or_none(legacy_row["payload"])
        is_migratable = (
            legacy_dataset is not None and legacy_dataset.dataset_id not in stored_dataset_ids
        )
        if not is_migratable:
            continue
        write_dataset(
            connection,
            dataset_from_legacy(
                legacy_dataset, recorded_at=datetime.fromisoformat(legacy_row["updated_at"])
            ),
        )
        migrated_dataset_count += 1
    LEGACY_EVALUATION_DATASETS.drop(connection)
    return migrated_dataset_count
```

Pyright cannot narrow `legacy_dataset` through the named boolean. If it complains, split the check into two guard clauses: `if legacy_dataset is None or legacy_dataset.dataset_id in stored_dataset_ids: continue`. The `ALTER TABLE` f-string uses module constants only, never input.

### `AD/sql/app_database.py`

```python
from rag_server.infrastructure.app_database.sql.datasets import SqlDatasetStore
from rag_server.infrastructure.app_database.sql.migrations import migrate_sql_app_database
...
        try:
            METADATA.create_all(engine)
            migrate_sql_app_database(engine)
        except self.vendor_errors as error:
            ...unchanged...
        self._datasets = SqlDatasetStore(engine=engine)
...
    @property
    @override
    def datasets(self) -> SqlDatasetStore:
        return self._datasets
```

`main.py` has the only *why*-comment kept in this area. Add no comments here.

### `AD/mongo/datasets.py` (full rewrite)

```python
from collections.abc import Iterator, Mapping, Sequence
from datetime import datetime

from pymongo import ASCENDING
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from typing_extensions import override

from rag_server.infrastructure.app_database.base import DatasetStore
from rag_server.infrastructure.app_database.mongo.history import MongoDocument
from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetCase,
    DatasetSummary,
    DatasetSummaryQuery,
)

DOCUMENT_ID_FIELD = "_id"
NAME_FIELD = "name"
KNOWLEDGE_BASE_IDS_FIELD = "knowledge_base_ids"
CASES_FIELD = "cases"
UPDATED_AT_FIELD = "updated_at"
CASE_ID_PATH = "cases.case_id"
MATCHED_CASE_PATH = "cases.$"
CASE_ID_FIELD = "case_id"
SUMMARY_PROJECTION = {
    "dataset_id": 1,
    "name": 1,
    "description": 1,
    "source": 1,
    "knowledge_base_ids": 1,
    "created_at": 1,
    "updated_at": 1,
    "case_count": {"$size": "$cases"},
}


def _fields_without_document_id(document: Mapping[str, object]) -> dict[str, object]:
    return {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name != DOCUMENT_ID_FIELD
    }


def dataset_document(dataset: Dataset) -> MongoDocument:
    return dataset.model_dump(mode="json")


class MongoDatasetStore(DatasetStore):
    vendor_errors = (PyMongoError,)

    def __init__(self, *, collection: Collection[MongoDocument]) -> None:
        self._collection = collection
        collection.create_index([(KNOWLEDGE_BASE_IDS_FIELD, ASCENDING)])
        collection.create_index([(NAME_FIELD, ASCENDING)])

    @override
    def _save(self, dataset: Dataset) -> None:
        self._collection.replace_one(
            {DOCUMENT_ID_FIELD: dataset.dataset_id},
            {DOCUMENT_ID_FIELD: dataset.dataset_id, **dataset_document(dataset)},
            upsert=True,
        )

    @override
    def _get(self, dataset_id: str) -> Dataset | None:
        document = self._collection.find_one({DOCUMENT_ID_FIELD: dataset_id})
        if document is None:
            return None
        return Dataset.model_validate(_fields_without_document_id(document))

    @override
    def _contains(self, dataset_id: str) -> bool:
        return self._collection.count_documents({DOCUMENT_ID_FIELD: dataset_id}, limit=1) > 0

    @override
    def _list_summaries(self, query: DatasetSummaryQuery) -> Sequence[DatasetSummary]:
        knowledge_base_filter: MongoDocument = (
            {}
            if query.knowledge_base_id is None
            else {KNOWLEDGE_BASE_IDS_FIELD: query.knowledge_base_id}
        )
        documents = (
            self._collection.find(knowledge_base_filter, projection=SUMMARY_PROJECTION)
            .sort([(NAME_FIELD, ASCENDING), (DOCUMENT_ID_FIELD, ASCENDING)])
            .limit(query.limit)
        )
        return [
            DatasetSummary.model_validate(_fields_without_document_id(document))
            for document in documents
        ]

    @override
    def _delete(self, dataset_id: str) -> bool:
        return self._collection.delete_one({DOCUMENT_ID_FIELD: dataset_id}).deleted_count > 0

    @override
    def _save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> bool:
        case_document = case.model_dump(mode="json")
        updated_at_value = updated_at.isoformat()
        replaced = self._collection.update_one(
            {DOCUMENT_ID_FIELD: dataset_id, CASE_ID_PATH: case.case_id},
            {"$set": {MATCHED_CASE_PATH: case_document, UPDATED_AT_FIELD: updated_at_value}},
        )
        if replaced.matched_count:
            return True
        appended = self._collection.update_one(
            {DOCUMENT_ID_FIELD: dataset_id},
            {"$push": {CASES_FIELD: case_document}, "$set": {UPDATED_AT_FIELD: updated_at_value}},
        )
        return appended.matched_count > 0

    @override
    def _delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> bool:
        removed = self._collection.update_one(
            {DOCUMENT_ID_FIELD: dataset_id, CASE_ID_PATH: case_id},
            {
                "$pull": {CASES_FIELD: {CASE_ID_FIELD: case_id}},
                "$set": {UPDATED_AT_FIELD: updated_at.isoformat()},
            },
        )
        return removed.matched_count > 0

    @override
    def _iter_all(self) -> Iterator[Dataset]:
        for document in self._collection.find({}):
            yield Dataset.model_validate(_fields_without_document_id(document))
```

The old code is `mongo/datasets.py::_dataset_from_document`. It returned a mapping typed `Mapping[str, object]`. Keep that typing so pyright is happy with `model_validate`.

### `AD/mongo/migrations.py` (new)

```python
from datetime import UTC, datetime

from pydantic import ValidationError
from pymongo.collection import Collection
from pymongo.database import Database

from rag_server.infrastructure.app_database.legacy_datasets import dataset_from_legacy
from rag_server.infrastructure.app_database.mongo.datasets import dataset_document
from rag_server.infrastructure.app_database.mongo.history import MongoDocument
from rag_server.infrastructure.app_database.schemas import LegacyEvaluationDataset
from rag_server.logging_config import get_logger

LEGACY_EVALUATION_DATASETS_COLLECTION = "evaluation_datasets"
DOCUMENT_ID_FIELD = "_id"

logger = get_logger(__name__)


def _legacy_dataset_or_none(document: MongoDocument) -> LegacyEvaluationDataset | None:
    legacy_fields = {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name != DOCUMENT_ID_FIELD
    }
    try:
        return LegacyEvaluationDataset.model_validate(legacy_fields)
    except ValidationError as error:
        logger.warning("legacy_evaluation_dataset_skipped", error=str(error))
        return None


def migrate_mongo_app_database(
    database: Database[MongoDocument], *, datasets_collection: Collection[MongoDocument]
) -> None:
    if LEGACY_EVALUATION_DATASETS_COLLECTION not in database.list_collection_names():
        return
    legacy_collection = database[LEGACY_EVALUATION_DATASETS_COLLECTION]
    migrated_at = datetime.now(UTC)
    migrated_dataset_count = 0
    for legacy_document in legacy_collection.find({}):
        legacy_dataset = _legacy_dataset_or_none(legacy_document)
        if legacy_dataset is None:
            continue
        dataset = dataset_from_legacy(legacy_dataset, recorded_at=migrated_at)
        datasets_collection.update_one(
            {DOCUMENT_ID_FIELD: dataset.dataset_id},
            {"$setOnInsert": dataset_document(dataset)},
            upsert=True,
        )
        migrated_dataset_count += 1
    legacy_collection.drop()
    logger.info("legacy_evaluation_datasets_migrated", count=migrated_dataset_count)
```

### `AD/mongo/app_database.py`

Replace `EVALUATION_DATASETS_COLLECTION = "evaluation_datasets"` with `DATASETS_COLLECTION = "datasets"`. Then extend the existing `try`, so that a `create_index` / migration failure closes the client:

```python
        database = self._client[database_name]
        try:
            self._history = MongoExecutionHistoryStore(collection=database[EXECUTIONS_COLLECTION])
            self._datasets = MongoDatasetStore(collection=database[DATASETS_COLLECTION])
            self._experiments = MongoExperimentStore(collection=database[EXPERIMENTS_COLLECTION])
            migrate_mongo_app_database(
                database, datasets_collection=database[DATASETS_COLLECTION]
            )
        except PyMongoError as error:
            self._client.close()
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=CONNECT_OPERATION, cause=str(error)
            ) from error
```

The `datasets` property returns `MongoDatasetStore`.

## Dependencies

- No new packages: `sqlalchemy` (installed, ≥ 2.1.5) and `pymongo` (installed, ≥ 4.19).
- `rag_server.logging_config.get_logger` (infrastructure already uses it in `infrastructure/datasets/dataset_files.py`).

## Integration Notes

- Module 02 (`copy_app_data`) and module 03 (`DatasetService`, `seed_datasets`) consume `DatasetStore`. They use only `save`, `get`, `contains`, `list_summaries`, `delete`, `save_case`, `delete_case` and `iter_all`.
- Module 05 writes `ExperimentSummary.dataset_name` / `knowledge_base_id`. `SqlExperimentStore` needs no code change: `SUMMARY_COLUMNS` comes from `ExperimentSummary.model_fields`, and `_experiment_row` dumps the summary.
- `UnknownEvaluationDatasetError` is gone. Module 05 updates `api/experiments/router.py`. Module 05 deletes `api/evaluations/router.py`, the other importer.
