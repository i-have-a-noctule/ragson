from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator, Callable, Generator, Sequence
from contextlib import AbstractAsyncContextManager, aclosing, contextmanager
from datetime import datetime
from typing import ClassVar, final

from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.entity_graphs.schemas import ChunkExtraction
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
    DefaultIndexRecord,
    EntityGraphRecord,
    ExperimentSummary,
    McpClientRecord,
    PendingIndexBuild,
    PendingTestsetGeneration,
    SavedChunkContext,
    SavedEvaluatorRecord,
    SavedExtraction,
    SavedJudgePromptRecord,
    SavedPromptRecord,
    StoredExperiment,
    StoredRun,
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

    async def _each[RowT](self, operation: str, rows: AsyncGenerator[RowT]) -> AsyncGenerator[RowT]:
        async with aclosing(rows):
            with self._operation_errors_wrapped(operation):
                async for row in rows:
                    yield row


class TestsetStore(AppDatabaseRepository, ABC):
    @final
    async def save(self, testset: Testset) -> None:
        with self._operation_errors_wrapped("save_testset"):
            await self._save(testset)

    @final
    async def get(self, testset_id: str) -> Testset:
        with self._operation_errors_wrapped("get_testset"):
            testset = await self._get(testset_id)
        if testset is None:
            raise UnknownTestsetError(testset_id=testset_id)
        return testset

    @final
    async def contains(self, testset_id: str) -> bool:
        with self._operation_errors_wrapped("contains_testset"):
            return await self._contains(testset_id)

    @final
    async def list_summaries(self, query: TestsetSummaryQuery) -> tuple[TestsetSummary, ...]:
        with self._operation_errors_wrapped("list_testsets"):
            return tuple(await self._list_summaries(query))

    @final
    async def delete(self, testset_id: str) -> None:
        with self._operation_errors_wrapped("delete_testset"):
            was_deleted = await self._delete(testset_id)
        if not was_deleted:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    async def update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("update_testset_details"):
            was_updated = await self._update_details(
                testset_id, name=name, description=description, updated_at=updated_at
            )
        if not was_updated:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    async def assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: Sequence[str], *, updated_at: datetime
    ) -> None:
        with self._operation_errors_wrapped("assign_testset_knowledge_bases"):
            was_assigned = await self._assign_knowledge_bases(
                testset_id, tuple(sorted(set(knowledge_base_ids))), updated_at=updated_at
            )
        if not was_assigned:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    async def save_case(self, testset_id: str, case: TestsetCase, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("save_testset_case"):
            was_saved = await self._save_case(testset_id, case, updated_at=updated_at)
        if not was_saved:
            raise UnknownTestsetError(testset_id=testset_id)

    @final
    async def delete_case(self, testset_id: str, case_id: str, *, updated_at: datetime) -> None:
        with self._operation_errors_wrapped("delete_testset_case"):
            was_deleted = await self._delete_case(testset_id, case_id, updated_at=updated_at)
            testset_exists = was_deleted or await self._contains(testset_id)
        if not testset_exists:
            raise UnknownTestsetError(testset_id=testset_id)
        if not was_deleted:
            raise UnknownTestsetCaseError(testset_id=testset_id, case_id=case_id)

    @final
    def iter_all(self) -> AsyncGenerator[Testset]:
        return self._each("iter_testsets", self._iter_all())

    @abstractmethod
    async def _save(self, testset: Testset) -> None: ...

    @abstractmethod
    async def _get(self, testset_id: str) -> Testset | None: ...

    @abstractmethod
    async def _contains(self, testset_id: str) -> bool: ...

    @abstractmethod
    async def _list_summaries(self, query: TestsetSummaryQuery) -> Sequence[TestsetSummary]: ...

    @abstractmethod
    async def _delete(self, testset_id: str) -> bool: ...

    @abstractmethod
    async def _update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    async def _assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    async def _save_case(
        self, testset_id: str, case: TestsetCase, *, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    async def _delete_case(
        self, testset_id: str, case_id: str, *, updated_at: datetime
    ) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> AsyncGenerator[Testset]: ...


class ExperimentStore(AppDatabaseRepository, ABC):
    @final
    async def save(self, experiment: StoredExperiment) -> None:
        with self._operation_errors_wrapped("save_experiment"):
            await self._save(experiment)

    @final
    async def get(self, experiment_id: str) -> StoredExperiment:
        with self._operation_errors_wrapped("get_experiment"):
            experiment = await self._get(experiment_id)
        if experiment is None:
            raise UnknownExperimentError(experiment_id=experiment_id)
        return experiment

    @final
    async def get_outline(self, experiment_id: str) -> StoredExperiment:
        """The experiment without its run rows."""
        with self._operation_errors_wrapped("get_experiment_outline"):
            experiment = await self._get_outline(experiment_id)
        if experiment is None:
            raise UnknownExperimentError(experiment_id=experiment_id)
        return experiment

    @final
    async def get_run(
        self, experiment_id: str, *, case_position: int, run_position: int
    ) -> StoredRun | None:
        with self._operation_errors_wrapped("get_experiment_run"):
            return await self._get_run(experiment_id, case_position, run_position)

    @final
    async def list_summaries(self, limit: int) -> tuple[ExperimentSummary, ...]:
        with self._operation_errors_wrapped("list_experiments"):
            return tuple(await self._list_summaries(limit))

    @final
    async def delete(self, experiment_id: str) -> None:
        with self._operation_errors_wrapped("delete_experiment"):
            was_deleted = await self._delete(experiment_id)
        if not was_deleted:
            raise UnknownExperimentError(experiment_id=experiment_id)

    @final
    def iter_all(self) -> AsyncGenerator[StoredExperiment]:
        return self._each("iter_experiments", self._iter_all())

    @final
    def iter_run_pages(self, experiment_id: str) -> AsyncGenerator[tuple[StoredRun, ...]]:
        """The run rows in the order of `get`, a page at a time."""
        return self._each("iter_experiment_runs", self._iter_run_pages(experiment_id))

    @abstractmethod
    async def _save(self, experiment: StoredExperiment) -> None: ...

    @abstractmethod
    async def _get(self, experiment_id: str) -> StoredExperiment | None: ...

    @abstractmethod
    async def _get_outline(self, experiment_id: str) -> StoredExperiment | None: ...

    @abstractmethod
    async def _get_run(
        self, experiment_id: str, case_position: int, run_position: int
    ) -> StoredRun | None: ...

    @abstractmethod
    async def _list_summaries(self, limit: int) -> Sequence[ExperimentSummary]: ...

    @abstractmethod
    async def _delete(self, experiment_id: str) -> bool: ...

    @abstractmethod
    def _iter_all(self) -> AsyncGenerator[StoredExperiment]: ...

    @abstractmethod
    def _iter_run_pages(self, experiment_id: str) -> AsyncGenerator[tuple[StoredRun, ...]]: ...


class IndexBuildResumeStore(AppDatabaseRepository, ABC):
    @final
    async def save_pending(self, build: PendingIndexBuild) -> None:
        with self._operation_errors_wrapped("save_pending_index_build"):
            await self._save_pending(build)

    @final
    async def delete_pending(
        self, knowledge_base_id: str, embedding_model: str, index_id: str
    ) -> None:
        with self._operation_errors_wrapped("delete_pending_index_build"):
            await self._delete_pending(knowledge_base_id, embedding_model, index_id)

    @final
    async def list_pending(self) -> tuple[PendingIndexBuild, ...]:
        with self._operation_errors_wrapped("list_pending_index_builds"):
            return tuple(await self._list_pending())

    @final
    async def load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        with self._operation_errors_wrapped("load_embedding_batch_checkpoint"):
            return await self._load_checkpoint(collection)

    @final
    async def save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        with self._operation_errors_wrapped("save_embedding_batch_checkpoint"):
            await self._save_checkpoint(checkpoint)

    @final
    async def clear_checkpoint(self, collection: str) -> None:
        with self._operation_errors_wrapped("clear_embedding_batch_checkpoint"):
            await self._clear_checkpoint(collection)

    @abstractmethod
    async def _save_pending(self, build: PendingIndexBuild) -> None: ...

    @abstractmethod
    async def _delete_pending(
        self, knowledge_base_id: str, embedding_model: str, index_id: str
    ) -> None: ...

    @abstractmethod
    async def _list_pending(self) -> Sequence[PendingIndexBuild]: ...

    @abstractmethod
    async def _load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None: ...

    @abstractmethod
    async def _save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None: ...

    @abstractmethod
    async def _clear_checkpoint(self, collection: str) -> None: ...


class TestsetGenerationResumeStore(AppDatabaseRepository, ABC):
    """Keeps each unfinished testset generation and its checkpoint, the JSON its owner wrote."""

    __test__ = False

    @final
    async def save_pending(self, generation: PendingTestsetGeneration) -> None:
        with self._operation_errors_wrapped("save_pending_testset_generation"):
            await self._save_pending(generation)

    @final
    async def delete_pending(self, generation_id: str) -> None:
        with self._operation_errors_wrapped("delete_pending_testset_generation"):
            await self._delete_pending(generation_id)

    @final
    async def list_pending(self) -> tuple[PendingTestsetGeneration, ...]:
        with self._operation_errors_wrapped("list_pending_testset_generations"):
            return tuple(await self._list_pending())

    @final
    async def load_checkpoint(self, generation_id: str) -> str | None:
        with self._operation_errors_wrapped("load_testset_generation_checkpoint"):
            return await self._load_checkpoint(generation_id)

    @final
    async def save_checkpoint(self, generation_id: str, payload: str) -> None:
        with self._operation_errors_wrapped("save_testset_generation_checkpoint"):
            await self._save_checkpoint(generation_id, payload)

    @final
    async def clear_checkpoint(self, generation_id: str) -> None:
        with self._operation_errors_wrapped("clear_testset_generation_checkpoint"):
            await self._clear_checkpoint(generation_id)

    @abstractmethod
    async def _save_pending(self, generation: PendingTestsetGeneration) -> None: ...

    @abstractmethod
    async def _delete_pending(self, generation_id: str) -> None: ...

    @abstractmethod
    async def _list_pending(self) -> Sequence[PendingTestsetGeneration]: ...

    @abstractmethod
    async def _load_checkpoint(self, generation_id: str) -> str | None: ...

    @abstractmethod
    async def _save_checkpoint(self, generation_id: str, payload: str) -> None: ...

    @abstractmethod
    async def _clear_checkpoint(self, generation_id: str) -> None: ...


class McpClientStore(AppDatabaseRepository, ABC):
    @final
    async def record(self, clients: Sequence[McpClientRecord]) -> None:
        with self._operation_errors_wrapped("record_mcp_clients"):
            await self._record(clients)

    @final
    async def list_all(self) -> tuple[McpClientRecord, ...]:
        with self._operation_errors_wrapped("list_mcp_clients"):
            return tuple(await self._list_all())

    @abstractmethod
    async def _record(self, clients: Sequence[McpClientRecord]) -> None: ...

    @abstractmethod
    async def _list_all(self) -> Sequence[McpClientRecord]: ...


class AppSettingStore(AppDatabaseRepository, ABC):
    @final
    async def get(self, name: AppSettingName) -> AppSettingRecord | None:
        with self._operation_errors_wrapped("get_app_setting"):
            return await self._get(name)

    @final
    async def save(self, setting: AppSettingRecord) -> None:
        with self._operation_errors_wrapped("save_app_setting"):
            await self._save(setting)

    @abstractmethod
    async def _get(self, name: AppSettingName) -> AppSettingRecord | None: ...

    @abstractmethod
    async def _save(self, setting: AppSettingRecord) -> None: ...


class DefaultIndexStore(AppDatabaseRepository, ABC):
    """The vector store and embedding model of the one default index of each knowledge base."""

    @final
    async def find(self, knowledge_base_id: str) -> DefaultIndexRecord | None:
        with self._operation_errors_wrapped("get_default_index"):
            return await self._find(knowledge_base_id)

    @final
    async def save(self, record: DefaultIndexRecord) -> None:
        with self._operation_errors_wrapped("save_default_index"):
            await self._save(record)

    @final
    async def list_all(self) -> tuple[DefaultIndexRecord, ...]:
        with self._operation_errors_wrapped("list_default_indexes"):
            return tuple(await self._list_all())

    @abstractmethod
    async def _find(self, knowledge_base_id: str) -> DefaultIndexRecord | None: ...

    @abstractmethod
    async def _save(self, record: DefaultIndexRecord) -> None: ...

    @abstractmethod
    async def _list_all(self) -> Sequence[DefaultIndexRecord]: ...


class PromptStore(AppDatabaseRepository, ABC):
    @final
    async def save(self, prompt: SavedPromptRecord) -> None:
        with self._operation_errors_wrapped("save_prompt"):
            await self._save(prompt)

    @final
    async def find(self, prompt_id: str) -> SavedPromptRecord | None:
        with self._operation_errors_wrapped("get_prompt"):
            return await self._find(prompt_id)

    @final
    async def find_by_name(self, name: str) -> SavedPromptRecord | None:
        with self._operation_errors_wrapped("get_prompt_by_name"):
            return await self._find_by_name(name)

    @final
    async def list_all(self) -> tuple[SavedPromptRecord, ...]:
        with self._operation_errors_wrapped("list_prompts"):
            return tuple(await self._list_all())

    @final
    async def delete(self, prompt_id: str) -> bool:
        with self._operation_errors_wrapped("delete_prompt"):
            return await self._delete(prompt_id)

    @abstractmethod
    async def _save(self, prompt: SavedPromptRecord) -> None: ...

    @abstractmethod
    async def _find(self, prompt_id: str) -> SavedPromptRecord | None: ...

    @abstractmethod
    async def _find_by_name(self, name: str) -> SavedPromptRecord | None: ...

    @abstractmethod
    async def _list_all(self) -> Sequence[SavedPromptRecord]: ...

    @abstractmethod
    async def _delete(self, prompt_id: str) -> bool: ...


class EvaluatorStore(AppDatabaseRepository, ABC):
    @final
    async def save(self, evaluator: SavedEvaluatorRecord) -> None:
        with self._operation_errors_wrapped("save_evaluator"):
            await self._save(evaluator)

    @final
    async def find(self, evaluator_id: str) -> SavedEvaluatorRecord | None:
        with self._operation_errors_wrapped("get_evaluator"):
            return await self._find(evaluator_id)

    @final
    async def find_by_name(self, name: str) -> SavedEvaluatorRecord | None:
        with self._operation_errors_wrapped("get_evaluator_by_name"):
            return await self._find_by_name(name)

    @final
    async def list_all(self) -> tuple[SavedEvaluatorRecord, ...]:
        with self._operation_errors_wrapped("list_evaluators"):
            return tuple(await self._list_all())

    @final
    async def delete(self, evaluator_id: str) -> bool:
        with self._operation_errors_wrapped("delete_evaluator"):
            return await self._delete(evaluator_id)

    @abstractmethod
    async def _save(self, evaluator: SavedEvaluatorRecord) -> None: ...

    @abstractmethod
    async def _find(self, evaluator_id: str) -> SavedEvaluatorRecord | None: ...

    @abstractmethod
    async def _find_by_name(self, name: str) -> SavedEvaluatorRecord | None: ...

    @abstractmethod
    async def _list_all(self) -> Sequence[SavedEvaluatorRecord]: ...

    @abstractmethod
    async def _delete(self, evaluator_id: str) -> bool: ...


class JudgePromptStore(AppDatabaseRepository, ABC):
    """One record per edited judge criterion; a criterion without a record uses its default."""

    @final
    async def save(self, judge_prompt: SavedJudgePromptRecord) -> None:
        with self._operation_errors_wrapped("save_judge_prompt"):
            await self._save(judge_prompt)

    @final
    async def list_all(self) -> tuple[SavedJudgePromptRecord, ...]:
        with self._operation_errors_wrapped("list_judge_prompts"):
            return tuple(await self._list_all())

    @final
    async def delete(self, criterion: JudgeCriterion) -> None:
        with self._operation_errors_wrapped("delete_judge_prompt"):
            await self._delete(criterion)

    @abstractmethod
    async def _save(self, judge_prompt: SavedJudgePromptRecord) -> None: ...

    @abstractmethod
    async def _list_all(self) -> Sequence[SavedJudgePromptRecord]: ...

    @abstractmethod
    async def _delete(self, criterion: JudgeCriterion) -> None: ...


class ChunkContextStore(AppDatabaseRepository, ABC):
    """The contexts models wrote for chunks. It only grows: one row is about 300 bytes."""

    @final
    async def load(self, keys: Sequence[str]) -> dict[str, str]:
        with self._operation_errors_wrapped("load_chunk_contexts"):
            return await self._load(keys)

    @final
    async def save(self, saved: SavedChunkContext) -> None:
        with self._operation_errors_wrapped("save_chunk_context"):
            await self._save(saved)

    @final
    def iter_all(self) -> AsyncGenerator[SavedChunkContext]:
        return self._each("iter_chunk_contexts", self._iter_all())

    @abstractmethod
    async def _load(self, keys: Sequence[str]) -> dict[str, str]: ...

    @abstractmethod
    async def _save(self, saved: SavedChunkContext) -> None: ...

    @abstractmethod
    def _iter_all(self) -> AsyncGenerator[SavedChunkContext]: ...


class EntityGraphRecords(AppDatabaseRepository, ABC):
    """The extraction of each chunk, shared by every index, and one record for each graph."""

    @final
    async def load_extractions(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]:
        with self._operation_errors_wrapped("load_entity_extractions"):
            return await self._load_extractions(chunk_keys)

    @final
    async def load_extractors(self, chunk_keys: Sequence[str]) -> dict[str, str]:
        """Who extracted each chunk; a chunk with no extraction has no entry."""
        with self._operation_errors_wrapped("load_entity_extractors"):
            return await self._load_extractors(chunk_keys)

    @final
    async def save_extraction(self, saved: SavedExtraction) -> None:
        with self._operation_errors_wrapped("save_entity_extraction"):
            await self._save_extraction(saved)

    @final
    def iter_extractions(self) -> AsyncGenerator[SavedExtraction]:
        return self._each("iter_entity_extractions", self._iter_extractions())

    @final
    async def save_graph(self, record: EntityGraphRecord) -> None:
        with self._operation_errors_wrapped("save_entity_graph"):
            await self._save_graph(record)

    @final
    async def find_graph(self, graph_id: str) -> EntityGraphRecord | None:
        with self._operation_errors_wrapped("find_entity_graph"):
            return await self._find_graph(graph_id)

    @final
    async def list_graphs(self) -> tuple[EntityGraphRecord, ...]:
        with self._operation_errors_wrapped("list_entity_graphs"):
            return tuple(await self._list_graphs())

    @final
    async def delete_graph(self, graph_id: str) -> None:
        with self._operation_errors_wrapped("delete_entity_graph"):
            await self._delete_graph(graph_id)

    @abstractmethod
    async def _load_extractions(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]: ...

    @abstractmethod
    async def _load_extractors(self, chunk_keys: Sequence[str]) -> dict[str, str]: ...

    @abstractmethod
    async def _save_extraction(self, saved: SavedExtraction) -> None: ...

    @abstractmethod
    def _iter_extractions(self) -> AsyncGenerator[SavedExtraction]: ...

    @abstractmethod
    async def _save_graph(self, record: EntityGraphRecord) -> None: ...

    @abstractmethod
    async def _find_graph(self, graph_id: str) -> EntityGraphRecord | None: ...

    @abstractmethod
    async def _list_graphs(self) -> Sequence[EntityGraphRecord]: ...

    @abstractmethod
    async def _delete_graph(self, graph_id: str) -> None: ...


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
    def testset_generations(self) -> TestsetGenerationResumeStore: ...

    @property
    @abstractmethod
    def mcp_clients(self) -> McpClientStore: ...

    @property
    @abstractmethod
    def app_settings(self) -> AppSettingStore: ...

    @property
    @abstractmethod
    def default_indexes(self) -> DefaultIndexStore: ...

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

    @property
    @abstractmethod
    def entity_graphs(self) -> EntityGraphRecords: ...


# Opens the database that is active now and keeps its client open until the block ends.
AppDatabaseOpener = Callable[[], AbstractAsyncContextManager[AppDatabase]]
