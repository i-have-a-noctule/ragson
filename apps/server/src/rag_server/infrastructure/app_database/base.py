from abc import ABC, abstractmethod
from collections.abc import Generator, Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime
from typing import ClassVar, final

from rag_sdk.core.managed_client import ManagedClient
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownDatasetCaseError,
    UnknownDatasetError,
    UnknownExecutionError,
    UnknownExperimentError,
)
from rag_server.infrastructure.app_database.schemas import (
    AppDatabaseName,
    Dataset,
    DatasetCase,
    DatasetSummary,
    DatasetSummaryQuery,
    ExecutionSummary,
    ExecutionSummaryQuery,
    ExperimentSummary,
    StoredExecution,
    StoredExperiment,
)


class AppDatabaseRepository:
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = ()

    @contextmanager
    def _operation_errors_wrapped(self, operation: str) -> Generator[None, None, None]:
        try:
            yield
        except self.vendor_errors as error:
            raise AppDatabaseOperationError(
                client=type(self).__name__, operation=operation, cause=str(error)
            ) from error


class ExecutionHistoryStore(AppDatabaseRepository, ABC):
    @final
    def save(self, execution: StoredExecution) -> None:
        with self._operation_errors_wrapped("save_execution"):
            self._save(execution)

    @final
    def get(self, execution_id: str) -> StoredExecution:
        with self._operation_errors_wrapped("get_execution"):
            execution = self._get(execution_id)
        if execution is None:
            raise UnknownExecutionError(execution_id=execution_id)
        return execution

    @final
    def list_summaries(self, query: ExecutionSummaryQuery) -> tuple[ExecutionSummary, ...]:
        with self._operation_errors_wrapped("list_executions"):
            return tuple(self._list_summaries(query))

    @final
    def iter_all(self) -> Iterator[StoredExecution]:
        executions = self._iter_all()
        while True:
            with self._operation_errors_wrapped("iter_executions"):
                execution = next(executions, None)
            if execution is None:
                return
            yield execution

    @abstractmethod
    def _save(self, execution: StoredExecution) -> None: ...

    @abstractmethod
    def _get(self, execution_id: str) -> StoredExecution | None: ...

    @abstractmethod
    def _list_summaries(self, query: ExecutionSummaryQuery) -> Sequence[ExecutionSummary]: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[StoredExecution]: ...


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
    def update_details(
        self, dataset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("update_dataset_details"):
            was_updated = self._update_details(
                dataset_id, name=name, description=description, updated_at=updated_at
            )
        if not was_updated:
            raise UnknownDatasetError(dataset_id=dataset_id)

    @final
    def assign_knowledge_bases(
        self, dataset_id: str, knowledge_base_ids: Sequence[str], *, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("assign_dataset_knowledge_bases"):
            was_assigned = self._assign_knowledge_bases(
                dataset_id, tuple(sorted(set(knowledge_base_ids))), updated_at=updated_at
            )
        if not was_assigned:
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
    def _update_details(
        self, dataset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    def _assign_knowledge_bases(
        self, dataset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    def _save_case(self, dataset_id: str, case: DatasetCase, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _delete_case(self, dataset_id: str, case_id: str, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[Dataset]: ...


class ExperimentStore(AppDatabaseRepository, ABC):
    @final
    def save(self, experiment: StoredExperiment) -> None:
        with self._operation_errors_wrapped("save_experiment"):
            self._save(experiment)

    @final
    def get(self, experiment_id: str) -> StoredExperiment:
        with self._operation_errors_wrapped("get_experiment"):
            experiment = self._get(experiment_id)
        if experiment is None:
            raise UnknownExperimentError(experiment_id=experiment_id)
        return experiment

    @final
    def list_summaries(self, limit: int) -> tuple[ExperimentSummary, ...]:
        with self._operation_errors_wrapped("list_experiments"):
            return tuple(self._list_summaries(limit))

    @final
    def iter_all(self) -> Iterator[StoredExperiment]:
        experiments = self._iter_all()
        while True:
            with self._operation_errors_wrapped("iter_experiments"):
                experiment = next(experiments, None)
            if experiment is None:
                return
            yield experiment

    @abstractmethod
    def _save(self, experiment: StoredExperiment) -> None: ...

    @abstractmethod
    def _get(self, experiment_id: str) -> StoredExperiment | None: ...

    @abstractmethod
    def _list_summaries(self, limit: int) -> Sequence[ExperimentSummary]: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[StoredExperiment]: ...


class AppDatabase(ManagedClient):
    family: ClassVar[str] = "app_database"
    name: ClassVar[AppDatabaseName]

    @property
    @abstractmethod
    def history(self) -> ExecutionHistoryStore: ...

    @property
    @abstractmethod
    def datasets(self) -> DatasetStore: ...

    @property
    @abstractmethod
    def experiments(self) -> ExperimentStore: ...
