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
    DatasetGenerationSummary,
    DatasetSource,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.datasets.dataset_files import read_dataset_files
from rag_server.infrastructure.datasets.schemas import DatasetFile, DatasetFileCase
from rag_server.infrastructure.datasets.uploaded_files import parse_uploaded_dataset
from rag_server.logging_config import get_logger

USER_DATASET_SOURCE: DatasetSource = "user"
SEED_DATASET_SOURCE: DatasetSource = "seed"
GENERATED_DATASET_SOURCE: DatasetSource = "generated"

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


def _newly_assigned_knowledge_base_ids(
    dataset: Dataset, knowledge_base_ids: Sequence[str]
) -> tuple[str, ...]:
    return tuple(
        knowledge_base_id
        for knowledge_base_id in knowledge_base_ids
        if knowledge_base_id not in dataset.knowledge_base_ids
    )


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
        logger.info("dataset_created", dataset_id=dataset.dataset_id, case_count=len(dataset.cases))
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

    def create_generated(
        self,
        *,
        knowledge_base_id: str,
        name: str,
        description: str,
        cases: Sequence[DatasetCase],
        generation: DatasetGenerationSummary,
    ) -> Dataset:
        self._ensure_knowledge_bases_exist((knowledge_base_id,))
        dataset = Dataset(
            dataset_id=_new_identifier(),
            name=name,
            description=description,
            source=GENERATED_DATASET_SOURCE,
            knowledge_base_ids=(knowledge_base_id,),
            cases=tuple(cases),
            generation=generation,
            created_at=generation.generated_at,
            updated_at=generation.generated_at,
        )
        self._store.save(dataset)
        logger.info(
            "dataset_generated",
            dataset_id=dataset.dataset_id,
            knowledge_base_id=knowledge_base_id,
            case_count=len(dataset.cases),
        )
        return dataset

    def import_uploaded(
        self, file_name: str, content: bytes, *, knowledge_base_id: str, name: str | None
    ) -> Dataset:
        dataset_file = parse_uploaded_dataset(file_name, content, name=name)
        return self.import_dataset(
            dataset_file.model_copy(update={"knowledge_base_ids": (knowledge_base_id,)})
        )

    def export_dataset(self, dataset_id: str) -> DatasetFile:
        return dataset_file_of(self._store.get(dataset_id))

    def update_dataset(self, dataset_id: str, patch: DatasetPatch) -> Dataset:
        dataset = self._store.get(dataset_id)
        self._store.update_details(
            dataset_id,
            name=dataset.name if patch.name is None else patch.name,
            description=dataset.description if patch.description is None else patch.description,
            updated_at=datetime.now(UTC),
        )
        logger.info("dataset_updated", dataset_id=dataset_id)
        return self._store.get(dataset_id)

    def delete_dataset(self, dataset_id: str) -> None:
        self._store.delete(dataset_id)
        logger.info("dataset_deleted", dataset_id=dataset_id)

    def assign_knowledge_bases(
        self, dataset_id: str, assignment: KnowledgeBaseAssignment
    ) -> Dataset:
        dataset = self._store.get(dataset_id)
        self._ensure_knowledge_bases_exist(
            _newly_assigned_knowledge_base_ids(dataset, assignment.knowledge_base_ids)
        )
        self._store.assign_knowledge_bases(
            dataset_id, assignment.knowledge_base_ids, updated_at=datetime.now(UTC)
        )
        assigned_dataset = self._store.get(dataset_id)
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
    is_assigned_to_knowledge_base = knowledge_base_id in dataset.knowledge_base_ids
    if not is_assigned_to_knowledge_base:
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
