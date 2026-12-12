from abc import ABC, abstractmethod
from collections.abc import Generator, Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime
from typing import ClassVar, final

from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.evaluation.schemas import JudgeCriterion
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownExperimentError,
    UnknownTestsetCaseError,
    UnknownTestsetError,
)
from ragson_server.infrastructure.app_database.schemas import (
    AppDatabaseName,
    AppSettingName,
    AppSettingRecord,
    ExperimentSummary,
    McpClientRecord,
    PendingIndexBuild,
    SavedChunkContext,
    SavedEvaluatorRecord,
    SavedJudgePromptRecord,
    SavedPromptRecord,
    StoredExperiment,
    Testset,
    TestsetCase,
    TestsetSummary,
    TestsetSummaryQuery,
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


class TestsetStore(AppDatabaseRepository, ABC):
    @final
    def save(self, testset: Testset) -> None:
        with self._operation_errors_wrapped("save_testset"):
            self._save(testset)

    @final
    def get(self, testset_id: str) -> Testset:
        with self._operation_errors_wrapped("get_testset"):
            testset = self._get(testset_id)
        if testset is None:
            raise UnknownTestsetError(testset_id=testset_id)
        return testset

    @final
    def contains(self, testset_id: str) -> bool:
        with self._operation_errors_wrapped("contains_testset"):
            return self._contains(testset_id)

    @final
    def list_summaries(self, query: TestsetSummaryQuery) -> tuple[TestsetSummary, ...]:
        with self._operation_errors_wrapped("list_testsets"):
            return tuple(self._list_summaries(query))

    @final
    def delete(self, testset_id: str) -> None:
        with self._operation_errors_wrapped("delete_testset"):
            was_deleted = self._delete(testset_id)
        if not was_deleted:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    def update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("update_testset_details"):
            was_updated = self._update_details(
                testset_id, name=name, description=description, updated_at=updated_at
            )
        if not was_updated:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    def assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: Sequence[str], *, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("assign_testset_knowledge_bases"):
            was_assigned = self._assign_knowledge_bases(
                testset_id, tuple(sorted(set(knowledge_base_ids))), updated_at=updated_at
            )
        if not was_assigned:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    def save_case(self, testset_id: str, case: TestsetCase, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("save_testset_case"):
            was_saved = self._save_case(testset_id, case, updated_at=updated_at)
        if not was_saved:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    def delete_case(self, testset_id: str, case_id: str, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("delete_testset_case"):
            was_deleted = self._delete_case(testset_id, case_id, updated_at=updated_at)
            testset_exists = was_deleted or self._contains(testset_id)
        if not testset_exists:
            raise UnknownTestsetError(testset_id=testset_id)
        if not was_deleted:
            raise UnknownTestsetCaseError(testset_id=testset_id, case_id=case_id)

    @final
    def iter_all(self) -> Iterator[Testset]:
        testsets = self._iter_all()
        while True:
            with self._operation_errors_wrapped("iter_testsets"):
                testset = next(testsets, None)
            if testset is None:
                return
            yield testset

    @abstractmethod
    def _save(self, testset: Testset) -> None: ...

    @abstractmethod
    def _get(self, testset_id: str) -> Testset | None: ...

    @abstractmethod
    def _contains(self, testset_id: str) -> bool: ...

    @abstractmethod
    def _list_summaries(self, query: TestsetSummaryQuery) -> Sequence[TestsetSummary]: ...

    @abstractmethod
    def _delete(self, testset_id: str) -> bool: ...

    @abstractmethod
    def _update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    def _assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    def _save_case(self, testset_id: str, case: TestsetCase, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _delete_case(self, testset_id: str, case_id: str, *, updated_at: datetime) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[Testset]: ...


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
    def delete(self, experiment_id: str) -> None:
        with self._operation_errors_wrapped("delete_experiment"):
            was_deleted = self._delete(experiment_id)
        if not was_deleted:
            raise UnknownExperimentError(experiment_id=experiment_id)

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
    def _delete(self, experiment_id: str) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[StoredExperiment]: ...


class IndexBuildResumeStore(AppDatabaseRepository, ABC):
    @final
    def save_pending(self, build: PendingIndexBuild) -> None:
        with self._operation_errors_wrapped("save_pending_index_build"):
            self._save_pending(build)

    @final
    def delete_pending(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> None:
        with self._operation_errors_wrapped("delete_pending_index_build"):
            self._delete_pending(knowledge_base_id, embedding_model, index_id)

    @final
    def list_pending(self) -> tuple[PendingIndexBuild, ...]:
        with self._operation_errors_wrapped("list_pending_index_builds"):
            return tuple(self._list_pending())

    @final
    def load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        with self._operation_errors_wrapped("load_embedding_batch_checkpoint"):
            return self._load_checkpoint(collection)

    @final
    def save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        with self._operation_errors_wrapped("save_embedding_batch_checkpoint"):
            self._save_checkpoint(checkpoint)

    @final
    def clear_checkpoint(self, collection: str) -> None:
        with self._operation_errors_wrapped("clear_embedding_batch_checkpoint"):
            self._clear_checkpoint(collection)

    @abstractmethod
    def _save_pending(self, build: PendingIndexBuild) -> None: ...

    @abstractmethod
    def _delete_pending(
        self, knowledge_base_id: str, embedding_model: str, index_id: str
    ) -> None: ...

    @abstractmethod
    def _list_pending(self) -> Sequence[PendingIndexBuild]: ...

    @abstractmethod
    def _load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None: ...

    @abstractmethod
    def _save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None: ...

    @abstractmethod
    def _clear_checkpoint(self, collection: str) -> None: ...


class McpClientStore(AppDatabaseRepository, ABC):
    @final
    def record(self, clients: Sequence[McpClientRecord]) -> None:
        with self._operation_errors_wrapped("record_mcp_clients"):
            self._record(clients)

    @final
    def list_all(self) -> tuple[McpClientRecord, ...]:
        with self._operation_errors_wrapped("list_mcp_clients"):
            return tuple(self._list_all())

    @abstractmethod
    def _record(self, clients: Sequence[McpClientRecord]) -> None: ...

    @abstractmethod
    def _list_all(self) -> Sequence[McpClientRecord]: ...


class AppSettingStore(AppDatabaseRepository, ABC):
    @final
    def get(self, name: AppSettingName) -> AppSettingRecord | None:
        with self._operation_errors_wrapped("get_app_setting"):
            return self._get(name)

    @final
    def save(self, setting: AppSettingRecord) -> None:
        with self._operation_errors_wrapped("save_app_setting"):
            self._save(setting)

    @abstractmethod
    def _get(self, name: AppSettingName) -> AppSettingRecord | None: ...

    @abstractmethod
    def _save(self, setting: AppSettingRecord) -> None: ...


class PromptStore(AppDatabaseRepository, ABC):
    @final
    def save(self, prompt: SavedPromptRecord) -> None:
        with self._operation_errors_wrapped("save_prompt"):
            self._save(prompt)

    @final
    def find(self, prompt_id: str) -> SavedPromptRecord | None:
        with self._operation_errors_wrapped("get_prompt"):
            return self._find(prompt_id)

    @final
    def find_by_name(self, name: str) -> SavedPromptRecord | None:
        with self._operation_errors_wrapped("get_prompt_by_name"):
            return self._find_by_name(name)

    @final
    def list_all(self) -> tuple[SavedPromptRecord, ...]:
        with self._operation_errors_wrapped("list_prompts"):
            return tuple(self._list_all())

    @final
    def delete(self, prompt_id: str) -> bool:
        with self._operation_errors_wrapped("delete_prompt"):
            return self._delete(prompt_id)

    @abstractmethod
    def _save(self, prompt: SavedPromptRecord) -> None: ...

    @abstractmethod
    def _find(self, prompt_id: str) -> SavedPromptRecord | None: ...

    @abstractmethod
    def _find_by_name(self, name: str) -> SavedPromptRecord | None: ...

    @abstractmethod
    def _list_all(self) -> Sequence[SavedPromptRecord]: ...

    @abstractmethod
    def _delete(self, prompt_id: str) -> bool: ...


class EvaluatorStore(AppDatabaseRepository, ABC):
    @final
    def save(self, evaluator: SavedEvaluatorRecord) -> None:
        with self._operation_errors_wrapped("save_evaluator"):
            self._save(evaluator)

    @final
    def find(self, evaluator_id: str) -> SavedEvaluatorRecord | None:
        with self._operation_errors_wrapped("get_evaluator"):
            return self._find(evaluator_id)

    @final
    def find_by_name(self, name: str) -> SavedEvaluatorRecord | None:
        with self._operation_errors_wrapped("get_evaluator_by_name"):
            return self._find_by_name(name)

    @final
    def list_all(self) -> tuple[SavedEvaluatorRecord, ...]:
        with self._operation_errors_wrapped("list_evaluators"):
            return tuple(self._list_all())

    @final
    def delete(self, evaluator_id: str) -> bool:
        with self._operation_errors_wrapped("delete_evaluator"):
            return self._delete(evaluator_id)

    @abstractmethod
    def _save(self, evaluator: SavedEvaluatorRecord) -> None: ...

    @abstractmethod
    def _find(self, evaluator_id: str) -> SavedEvaluatorRecord | None: ...

    @abstractmethod
    def _find_by_name(self, name: str) -> SavedEvaluatorRecord | None: ...

    @abstractmethod
    def _list_all(self) -> Sequence[SavedEvaluatorRecord]: ...

    @abstractmethod
    def _delete(self, evaluator_id: str) -> bool: ...


class JudgePromptStore(AppDatabaseRepository, ABC):
    """One record per edited judge criterion; a criterion without a record uses its default."""

    @final
    def save(self, judge_prompt: SavedJudgePromptRecord) -> None:
        with self._operation_errors_wrapped("save_judge_prompt"):
            self._save(judge_prompt)

    @final
    def list_all(self) -> tuple[SavedJudgePromptRecord, ...]:
        with self._operation_errors_wrapped("list_judge_prompts"):
            return tuple(self._list_all())

    @final
    def delete(self, criterion: JudgeCriterion) -> None:
        with self._operation_errors_wrapped("delete_judge_prompt"):
            self._delete(criterion)

    @abstractmethod
    def _save(self, judge_prompt: SavedJudgePromptRecord) -> None: ...

    @abstractmethod
    def _list_all(self) -> Sequence[SavedJudgePromptRecord]: ...

    @abstractmethod
    def _delete(self, criterion: JudgeCriterion) -> None: ...


class ChunkContextStore(AppDatabaseRepository, ABC):
    """The contexts models wrote for chunks. It only grows: one row is about 300 bytes."""

    @final
    def load(self, keys: Sequence[str]) -> dict[str, str]:
        with self._operation_errors_wrapped("load_chunk_contexts"):
            return self._load(keys)

    @final
    def save(self, saved: SavedChunkContext) -> None:
        with self._operation_errors_wrapped("save_chunk_context"):
            self._save(saved)

    @final
    def iter_all(self) -> Iterator[SavedChunkContext]:
        with self._operation_errors_wrapped("iter_chunk_contexts"):
            yield from self._iter_all()

    @abstractmethod
    def _load(self, keys: Sequence[str]) -> dict[str, str]: ...

    @abstractmethod
    def _save(self, saved: SavedChunkContext) -> None: ...

    @abstractmethod
    def _iter_all(self) -> Iterator[SavedChunkContext]: ...


class AppDatabase(ManagedClient):
    family: ClassVar[str] = "app_database"
    name: ClassVar[AppDatabaseName]

    @property
    @abstractmethod
    def testsets(self) -> TestsetStore: ...

    @property
    @abstractmethod
    def experiments(self) -> ExperimentStore: ...

    @property
    @abstractmethod
    def index_builds(self) -> IndexBuildResumeStore: ...

    @property
    @abstractmethod
    def mcp_clients(self) -> McpClientStore: ...

    @property
    @abstractmethod
    def app_settings(self) -> AppSettingStore: ...

    @property
    @abstractmethod
    def prompts(self) -> PromptStore: ...

    @property
    @abstractmethod
    def evaluators(self) -> EvaluatorStore: ...

    @property
    @abstractmethod
    def judge_prompts(self) -> JudgePromptStore: ...

    @property
    @abstractmethod
    def chunk_contexts(self) -> ChunkContextStore: ...
