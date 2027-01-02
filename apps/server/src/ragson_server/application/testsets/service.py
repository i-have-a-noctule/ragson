from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from pydantic import TypeAdapter

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.evaluation.schemas import EvaluationCase
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.service import existing_concept_paths
from ragson_server.application.testsets.errors import (
    EmptyTestsetSelectionError,
    TestsetCaseLimitError,
    TestsetNotAssignedError,
    UnknownExperimentCasesError,
)
from ragson_server.application.testsets.schemas import (
    KnowledgeBaseAssignment,
    TestsetCaseDraft,
    TestsetCasePatch,
    TestsetDraft,
    TestsetPatch,
)
from ragson_server.infrastructure.app_database.base import AppSettingStore, TestsetStore
from ragson_server.infrastructure.app_database.errors import UnknownTestsetCaseError
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_TESTSET_CASES,
    AppSettingName,
    AppSettingRecord,
    Testset,
    TestsetCase,
    TestsetGenerationSummary,
    TestsetSource,
    TestsetSummary,
    TestsetSummaryQuery,
)
from ragson_server.infrastructure.testsets.schemas import TestsetFile, TestsetFileCase
from ragson_server.infrastructure.testsets.testset_files import read_testset_files
from ragson_server.infrastructure.testsets.uploaded_files import parse_uploaded_testset
from ragson_server.logging_config import get_logger

USER_TESTSET_SOURCE: TestsetSource = "user"
SEED_TESTSET_SOURCE: TestsetSource = "seed"
RETIRED_SEED_TESTSET_IDS = ("noctule_corp", "demo_noctule_corp")
SEEDED_TESTSET_IDS_ADAPTER = TypeAdapter(tuple[str, ...])
GENERATED_TESTSET_SOURCE: TestsetSource = "generated"
BENCHMARK_TESTSET_SOURCE: TestsetSource = "benchmark"

logger = get_logger(__name__)


def _new_identifier() -> str:
    return uuid4().hex


def _case_from_draft(draft: TestsetCaseDraft, *, case_id: str) -> TestsetCase:
    return TestsetCase(
        case_id=case_id,
        question=draft.question,
        expected_answer=draft.expected_answer,
        category=draft.category,
        expected_source_paths=draft.expected_source_paths,
        source_page=draft.source_page,
    )


def _case_from_file(file_case: TestsetFileCase) -> TestsetCase:
    return TestsetCase(
        case_id=file_case.case_id or _new_identifier(),
        question=file_case.question,
        expected_answer=file_case.expected_answer,
        category=file_case.category,
        expected_source_paths=file_case.expected_source_paths,
        source_page=file_case.source_page,
    )


def testset_from_file(
    testset_file: TestsetFile, *, testset_id: str, source: TestsetSource, recorded_at: datetime
) -> Testset:
    return Testset(
        testset_id=testset_id,
        name=testset_file.name,
        description=testset_file.description,
        source=source,
        knowledge_base_ids=testset_file.knowledge_base_ids,
        cases=tuple(_case_from_file(file_case) for file_case in testset_file.cases),
        created_at=recorded_at,
        updated_at=recorded_at,
    )


def testset_file_of(testset: Testset) -> TestsetFile:
    return TestsetFile(
        testset_id=testset.testset_id,
        name=testset.name,
        description=testset.description,
        knowledge_base_ids=testset.knowledge_base_ids,
        cases=tuple(
            TestsetFileCase(
                case_id=case.case_id,
                question=case.question,
                expected_answer=case.expected_answer,
                category=case.category,
                expected_source_paths=case.expected_source_paths,
                source_page=case.source_page,
            )
            for case in testset.cases
        ),
    )


def _case_of(testset: Testset, case_id: str) -> TestsetCase:
    matching_case = next((case for case in testset.cases if case.case_id == case_id), None)
    if matching_case is None:
        raise UnknownTestsetCaseError(testset_id=testset.testset_id, case_id=case_id)
    return matching_case


def _patched_case(case: TestsetCase, patch: TestsetCasePatch) -> TestsetCase:
    """A new first source clears the old page, which counted the pages of another file."""
    changes = patch.model_dump(exclude_unset=True)
    patched_case = TestsetCase.model_validate({**case.model_dump(), **changes})
    has_new_source = patched_case.expected_source_paths[:1] != case.expected_source_paths[:1]
    has_outdated_page = has_new_source and "source_page" not in changes
    if has_outdated_page:
        return patched_case.model_copy(update={"source_page": None})
    return patched_case


def _newly_assigned_knowledge_base_ids(
    testset: Testset, knowledge_base_ids: Sequence[str]
) -> tuple[str, ...]:
    return tuple(
        knowledge_base_id
        for knowledge_base_id in knowledge_base_ids
        if knowledge_base_id not in testset.knowledge_base_ids
    )


class TestsetService:
    def __init__(self, *, store: TestsetStore, knowledge_bases_directory: Path) -> None:
        self._store = store
        self._knowledge_bases_directory = knowledge_bases_directory

    async def list_testsets(self, query: TestsetSummaryQuery) -> tuple[TestsetSummary, ...]:
        return await self._store.list_summaries(query)

    async def get_testset(self, testset_id: str) -> Testset:
        return await self._store.get(testset_id)

    async def create_testset(self, draft: TestsetDraft) -> Testset:
        self._ensure_knowledge_bases_exist(draft.knowledge_base_ids)
        created_at = datetime.now(UTC)
        testset = Testset(
            testset_id=_new_identifier(),
            name=draft.name,
            description=draft.description,
            source=USER_TESTSET_SOURCE,
            knowledge_base_ids=draft.knowledge_base_ids,
            cases=tuple(
                _case_from_draft(case_draft, case_id=_new_identifier())
                for case_draft in draft.cases
            ),
            created_at=created_at,
            updated_at=created_at,
        )
        await self._store.save(testset)
        logger.info("testset_created", testset_id=testset.testset_id, case_count=len(testset.cases))
        return testset

    async def import_testset(self, testset_file: TestsetFile) -> Testset:
        self._ensure_knowledge_bases_exist(testset_file.knowledge_base_ids)
        testset = testset_from_file(
            testset_file,
            testset_id=_new_identifier(),
            source=USER_TESTSET_SOURCE,
            recorded_at=datetime.now(UTC),
        )
        await self._store.save(testset)
        logger.info(
            "testset_imported", testset_id=testset.testset_id, case_count=len(testset.cases)
        )
        return testset

    async def install_benchmark_testset(
        self, testset_file: TestsetFile, knowledge_base_id: str
    ) -> None:
        testset_id = testset_file.testset_id or knowledge_base_id
        recorded_at = datetime.now(UTC)
        if not await self._store.contains(testset_id):
            await self._store.save(
                testset_from_file(
                    testset_file,
                    testset_id=testset_id,
                    source=BENCHMARK_TESTSET_SOURCE,
                    recorded_at=recorded_at,
                )
            )
            logger.info(
                "benchmark_testset_created",
                testset_id=testset_id,
                case_count=len(testset_file.cases),
            )
            return
        kept_testset = await self._store.get(testset_id)
        if knowledge_base_id in kept_testset.knowledge_base_ids:
            return
        await self._store.assign_knowledge_bases(
            testset_id,
            (*kept_testset.knowledge_base_ids, knowledge_base_id),
            updated_at=recorded_at,
        )
        logger.info(
            "benchmark_testset_reassigned",
            testset_id=testset_id,
            knowledge_base_id=knowledge_base_id,
        )

    async def create_generated(
        self,
        *,
        knowledge_base_id: str,
        name: str,
        description: str,
        cases: Sequence[TestsetCase],
        generation: TestsetGenerationSummary,
    ) -> Testset:
        self._ensure_knowledge_bases_exist((knowledge_base_id,))
        testset = Testset(
            testset_id=_new_identifier(),
            name=name,
            description=description,
            source=GENERATED_TESTSET_SOURCE,
            knowledge_base_ids=(knowledge_base_id,),
            cases=tuple(cases),
            generation=generation,
            created_at=generation.generated_at,
            updated_at=generation.generated_at,
        )
        await self._store.save(testset)
        logger.info(
            "testset_generated",
            testset_id=testset.testset_id,
            knowledge_base_id=knowledge_base_id,
            case_count=len(testset.cases),
        )
        return testset

    async def import_uploaded(
        self, file_name: str, content: bytes, *, knowledge_base_id: str, name: str | None
    ) -> Testset:
        testset_file = await run_blocking(
            BlockingPool.FILES_AND_CPU, parse_uploaded_testset, file_name, content, name=name
        )
        return await self.import_testset(
            testset_file.model_copy(update={"knowledge_base_ids": (knowledge_base_id,)})
        )

    async def export_testset(self, testset_id: str) -> TestsetFile:
        return testset_file_of(await self._store.get(testset_id))

    async def update_testset(self, testset_id: str, patch: TestsetPatch) -> Testset:
        testset = await self._store.get(testset_id)
        await self._store.update_details(
            testset_id,
            name=testset.name if patch.name is None else patch.name,
            description=testset.description if patch.description is None else patch.description,
            updated_at=datetime.now(UTC),
        )
        logger.info("testset_updated", testset_id=testset_id)
        return await self._store.get(testset_id)

    async def delete_testset(self, testset_id: str) -> None:
        await self._store.delete(testset_id)
        logger.info("testset_deleted", testset_id=testset_id)

    async def assign_knowledge_bases(
        self, testset_id: str, assignment: KnowledgeBaseAssignment
    ) -> Testset:
        testset = await self._store.get(testset_id)
        self._ensure_knowledge_bases_exist(
            _newly_assigned_knowledge_base_ids(testset, assignment.knowledge_base_ids)
        )
        await self._store.assign_knowledge_bases(
            testset_id, assignment.knowledge_base_ids, updated_at=datetime.now(UTC)
        )
        assigned_testset = await self._store.get(testset_id)
        logger.info(
            "testset_knowledge_bases_assigned",
            testset_id=testset_id,
            knowledge_base_ids=list(assigned_testset.knowledge_base_ids),
        )
        return assigned_testset

    async def add_case(self, testset_id: str, draft: TestsetCaseDraft) -> TestsetCase:
        testset = await self._store.get(testset_id)
        has_reached_case_limit = len(testset.cases) >= MAXIMUM_TESTSET_CASES
        if has_reached_case_limit:
            raise TestsetCaseLimitError(testset_id=testset_id, maximum_cases=MAXIMUM_TESTSET_CASES)
        added_case = _case_from_draft(draft, case_id=_new_identifier())
        await self._store.save_case(testset_id, added_case, updated_at=datetime.now(UTC))
        logger.info("testset_case_added", testset_id=testset_id, case_id=added_case.case_id)
        return added_case

    async def update_case(
        self, testset_id: str, case_id: str, patch: TestsetCasePatch
    ) -> TestsetCase:
        current_case = _case_of(await self._store.get(testset_id), case_id)
        updated_case = _patched_case(current_case, patch)
        await self._store.save_case(testset_id, updated_case, updated_at=datetime.now(UTC))
        logger.info("testset_case_updated", testset_id=testset_id, case_id=case_id)
        return updated_case

    async def delete_case(self, testset_id: str, case_id: str) -> None:
        await self._store.delete_case(testset_id, case_id, updated_at=datetime.now(UTC))
        logger.info("testset_case_deleted", testset_id=testset_id, case_id=case_id)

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


async def retire_seed_testsets(store: TestsetStore, knowledge_bases_directory: Path) -> None:
    """Removes a seed testset the repo no longer ships once its knowledge base is gone."""
    for testset_id in RETIRED_SEED_TESTSET_IDS:
        if not await store.contains(testset_id):
            continue
        testset = await store.get(testset_id)
        knowledge_base_is_gone = not any(
            (knowledge_bases_directory / knowledge_base_id).is_dir()
            for knowledge_base_id in testset.knowledge_base_ids
        )
        if testset.source == SEED_TESTSET_SOURCE and knowledge_base_is_gone:
            await store.delete(testset_id)
            logger.info("retired_seed_testset_removed", testset_id=testset_id)


async def seed_testsets(
    store: TestsetStore, setting_store: AppSettingStore, testsets_directory: Path
) -> int:
    """Saves each shipped testset once, so a seed testset the user deleted stays deleted."""
    seeded_testset_ids = set(await _seeded_testset_ids(setting_store))
    seeded_count = 0
    for testset_file in read_testset_files(testsets_directory):
        testset_id = testset_file.testset_id
        if testset_id is None:
            logger.warning(
                "testset_seed_file_skipped", name=testset_file.name, reason="missing_testset_id"
            )
            continue
        if testset_id in seeded_testset_ids:
            continue
        if not await store.contains(testset_id):
            await store.save(
                testset_from_file(
                    testset_file,
                    testset_id=testset_id,
                    source=SEED_TESTSET_SOURCE,
                    recorded_at=datetime.now(UTC),
                )
            )
            seeded_count += 1
        seeded_testset_ids.add(testset_id)
        await _record_seeded_testset_ids(setting_store, seeded_testset_ids)
    return seeded_count


async def _seeded_testset_ids(setting_store: AppSettingStore) -> tuple[str, ...]:
    stored = await setting_store.get(AppSettingName.SEEDED_TESTSET_IDS)
    if stored is None:
        return ()
    return SEEDED_TESTSET_IDS_ADAPTER.validate_json(stored.value)


async def _record_seeded_testset_ids(
    setting_store: AppSettingStore, seeded_testset_ids: set[str]
) -> None:
    await setting_store.save(
        AppSettingRecord(
            name=AppSettingName.SEEDED_TESTSET_IDS,
            value=SEEDED_TESTSET_IDS_ADAPTER.dump_json(tuple(sorted(seeded_testset_ids))).decode(),
            updated_at=datetime.now(UTC),
        )
    )


def _cases_by_ids(testset: Testset, case_ids: Sequence[str] | None) -> tuple[TestsetCase, ...]:
    if case_ids is None:
        return testset.cases
    cases_by_id = {case.case_id: case for case in testset.cases}
    unknown_case_ids = [case_id for case_id in case_ids if case_id not in cases_by_id]
    if unknown_case_ids:
        raise UnknownExperimentCasesError(testset_id=testset.testset_id, case_ids=unknown_case_ids)
    return tuple(cases_by_id[case_id] for case_id in case_ids)


def select_experiment_cases(
    testset: Testset,
    *,
    knowledge_base_id: str,
    case_ids: Sequence[str] | None,
    knowledge_base_root: Path,
) -> tuple[TestsetCase, ...]:
    is_assigned_to_knowledge_base = knowledge_base_id in testset.knowledge_base_ids
    if not is_assigned_to_knowledge_base:
        raise TestsetNotAssignedError(
            testset_id=testset.testset_id, knowledge_base_id=knowledge_base_id
        )
    selected_cases = _cases_by_ids(testset, case_ids)
    if not selected_cases:
        raise EmptyTestsetSelectionError(testset_id=testset.testset_id)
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


def evaluation_case(case: TestsetCase) -> EvaluationCase:
    return EvaluationCase(
        case_id=case.case_id,
        question=case.question,
        expected_answer=case.expected_answer,
        expected_source_paths=case.expected_source_paths,
        category=case.category,
    )
