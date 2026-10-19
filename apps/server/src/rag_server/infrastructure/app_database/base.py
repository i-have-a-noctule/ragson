from abc import ABC, abstractmethod
from collections.abc import Generator, Iterator, Sequence
from contextlib import contextmanager
from typing import ClassVar, final

from rag_sdk.core.managed_client import ManagedClient
from rag_sdk.evaluation.schemas import EvaluationDataset
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownEvaluationDatasetError,
    UnknownExecutionError,
    UnknownExperimentError,
)
from rag_server.infrastructure.app_database.schemas import (
    AppDatabaseName,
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


class EvaluationDatasetStore(AppDatabaseRepository, ABC):
    @final
    def save(self, dataset: EvaluationDataset) -> None:
        with self._operation_errors_wrapped("save_dataset"):
            self._save(dataset)

    @final
    def get(self, dataset_id: str) -> EvaluationDataset:
        with self._operation_errors_wrapped("get_dataset"):
            dataset = self._get(dataset_id)
        if dataset is None:
            raise UnknownEvaluationDatasetError(dataset_id=dataset_id)
        return dataset

    @final
    def list_ids(self) -> tuple[str, ...]:
        with self._operation_errors_wrapped("list_datasets"):
            return tuple(sorted(self._list_ids()))

    @final
    def iter_all(self) -> Iterator[EvaluationDataset]:
        datasets = self._iter_all()
        while True:
            with self._operation_errors_wrapped("iter_datasets"):
                dataset = next(datasets, None)
            if dataset is None:
                return
            yield dataset

    @abstractmethod
    def _save(self, dataset: EvaluationDataset) -> None: ...

    @abstractmethod
    def _get(self, dataset_id: str) -> EvaluationDataset | None: ...

    @abstractmethod
    def _list_ids(self) -> Sequence[str]: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[EvaluationDataset]: ...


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
    def datasets(self) -> EvaluationDatasetStore: ...

    @property
    @abstractmethod
    def experiments(self) -> ExperimentStore: ...
