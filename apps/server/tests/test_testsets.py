import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, text

from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_server.application.knowledge_bases.service import existing_concept_paths
from ragson_server.application.testsets.errors import (
    EmptyTestsetSelectionError,
    TestsetNotAssignedError,
    UnknownExperimentCasesError,
)
from ragson_server.application.testsets.schemas import KnowledgeBaseAssignment
from ragson_server.application.testsets.service import TestsetService, select_experiment_cases
from ragson_server.infrastructure.app_database.errors import (
    UnknownTestsetCaseError,
    UnknownTestsetError,
)
from ragson_server.infrastructure.app_database.schemas import (
    Testset,
    TestsetCase,
    TestsetSummaryQuery,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, connected_app_database, write_demo_bundle
from tests.test_api_e2e import make_client

RECORDED_AT = datetime(2026, 10, 19, tzinfo=UTC)
PTO_CASE = TestsetCase(
    case_id="pto",
    question="How many vacation days?",
    expected_answer="26 vacation days",
    category="policies",
    expected_source_paths=("policies/pto.md",),
)
BADGE_CASE = TestsetCase(
    case_id="badge",
    question="Where do I collect my badge?",
    expected_answer="At the front desk",
)


def make_testset(testset_id: str, *, name: str, knowledge_base_ids: tuple[str, ...]) -> Testset:
    return Testset(
        testset_id=testset_id,
        name=name,
        source="user",
        knowledge_base_ids=knowledge_base_ids,
        cases=(PTO_CASE, BADGE_CASE),
        created_at=RECORDED_AT,
        updated_at=RECORDED_AT,
    )


async def test_sql_testset_store_keeps_cases_assignments_and_order(tmp_path):
    testsets = connected_app_database(tmp_path / "rag.sqlite3").testsets
    await testsets.save(
        make_testset("b", name="Beta", knowledge_base_ids=("kb_two", "kb_one", "kb_one"))
    )
    await testsets.save(make_testset("a", name="Alpha", knowledge_base_ids=("kb_two",)))
    later = datetime(2026, 10, 20, tzinfo=UTC)

    edited_case = PTO_CASE.model_copy(update={"question": "Vacation days?"})
    added_case = TestsetCase(case_id="parking", question="Parking?", expected_answer="Level -2")
    await testsets.save_case("b", edited_case, updated_at=later)
    await testsets.save_case("b", added_case, updated_at=later)
    await testsets.delete_case("b", BADGE_CASE.case_id, updated_at=later)

    stored = await testsets.get("b")
    assert stored.knowledge_base_ids == ("kb_one", "kb_two")
    assert stored.cases == (edited_case, added_case)
    assert stored.updated_at == later
    summaries = await testsets.list_summaries(TestsetSummaryQuery())
    assert [(summary.name, summary.case_count) for summary in summaries] == [
        ("Alpha", 2),
        ("Beta", 2),
    ]
    assigned_to_one = await testsets.list_summaries(TestsetSummaryQuery(knowledge_base_id="kb_one"))
    assert [summary.testset_id for summary in assigned_to_one] == ["b"]
    assert [testset.testset_id async for testset in testsets.iter_all()] == ["a", "b"]

    with pytest.raises(UnknownTestsetCaseError):
        await testsets.delete_case("b", "missing", updated_at=later)
    with pytest.raises(UnknownTestsetError):
        await testsets.delete_case("missing", "pto", updated_at=later)
    with pytest.raises(UnknownTestsetError):
        await testsets.save_case("missing", PTO_CASE, updated_at=later)

    await testsets.delete("b")
    assert await testsets.contains("b") is False
    assert await testsets.list_summaries(TestsetSummaryQuery(knowledge_base_id="kb_one")) == ()
    with pytest.raises(UnknownTestsetError):
        await testsets.delete("b")


async def test_sql_boot_migrates_legacy_testsets_and_experiment_columns(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    legacy_payload = {
        "dataset_id": "legacy",
        "knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID,
        "cases": [PTO_CASE.model_dump(mode="json", exclude={"category"})],
    }
    engine = create_engine(f"sqlite:///{database_path}")
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE evaluation_datasets (dataset_id TEXT PRIMARY KEY, "
                "knowledge_base_id TEXT NOT NULL, payload TEXT NOT NULL, updated_at TEXT NOT NULL)"
            )
        )
        connection.execute(
            text("INSERT INTO evaluation_datasets VALUES (:id, :kb, :payload, :updated_at)"),
            [
                {
                    "id": "legacy",
                    "kb": DEMO_KNOWLEDGE_BASE_ID,
                    "payload": json.dumps(legacy_payload),
                    "updated_at": RECORDED_AT.isoformat(),
                },
                {
                    "id": "broken",
                    "kb": DEMO_KNOWLEDGE_BASE_ID,
                    "payload": "{}",
                    "updated_at": RECORDED_AT.isoformat(),
                },
            ],
        )
        connection.execute(
            text(
                "CREATE TABLE experiments (experiment_id TEXT PRIMARY KEY, name TEXT NOT NULL, "
                "dataset_id TEXT NOT NULL, status TEXT NOT NULL, strategies TEXT NOT NULL, "
                "created_at TEXT NOT NULL, finished_at TEXT, payload TEXT NOT NULL)"
            )
        )
    engine.dispose()

    app_database = connected_app_database(database_path)

    migrated = await app_database.testsets.get("legacy")
    assert migrated.source == "seed"
    assert migrated.name == "legacy"
    assert migrated.knowledge_base_ids == (DEMO_KNOWLEDGE_BASE_ID,)
    assert migrated.cases[0].question == PTO_CASE.question
    assert migrated.created_at == RECORDED_AT
    assert await app_database.testsets.contains("broken") is False
    inspector = inspect(create_engine(f"sqlite:///{database_path}"))
    assert inspector.has_table("evaluation_datasets") is True
    experiment_columns = {column["name"] for column in inspector.get_columns("experiments")}
    assert {"testset_id", "testset_name", "knowledge_base_id"} <= experiment_columns
    assert await connected_app_database(database_path).testsets.contains("legacy")


async def test_detail_and_assignment_updates_keep_cases_saved_meanwhile(tmp_path):
    testsets = connected_app_database(tmp_path / "rag.sqlite3").testsets
    await testsets.save(make_testset("d", name="Demo", knowledge_base_ids=("kb_one",)))
    added_case = TestsetCase(case_id="parking", question="Parking?", expected_answer="Level -2")
    await testsets.save_case("d", added_case, updated_at=RECORDED_AT)

    await testsets.update_details(
        "d", name="Renamed", description="New text", updated_at=RECORDED_AT
    )
    await testsets.assign_knowledge_bases(
        "d", ["kb_two", "kb_two", "kb_one"], updated_at=RECORDED_AT
    )

    stored = await testsets.get("d")
    assert (stored.name, stored.description) == ("Renamed", "New text")
    assert stored.knowledge_base_ids == ("kb_one", "kb_two")
    assert stored.cases[-1] == added_case
    with pytest.raises(UnknownTestsetError):
        await testsets.update_details("missing", name="x", description="", updated_at=RECORDED_AT)
    with pytest.raises(UnknownTestsetError):
        await testsets.assign_knowledge_bases("missing", [], updated_at=RECORDED_AT)


def test_experiment_case_selection_checks_assignment_ids_and_source_paths(tmp_path):
    knowledge_base_root = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    (knowledge_base_root / "policies").mkdir(parents=True)
    (knowledge_base_root / "policies" / "pto.md").write_text("26 days", encoding="utf-8")
    testset = make_testset("d", name="Demo", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,))

    selected = select_experiment_cases(
        testset,
        knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
        case_ids=None,
        knowledge_base_root=knowledge_base_root,
    )
    assert [case.case_id for case in selected] == ["pto", "badge"]
    assert selected[0].expected_source_paths == ("policies/pto.md",)
    with pytest.raises(TestsetNotAssignedError):
        select_experiment_cases(
            testset,
            knowledge_base_id="other_kb",
            case_ids=None,
            knowledge_base_root=knowledge_base_root,
        )
    with pytest.raises(UnknownExperimentCasesError, match="missing"):
        select_experiment_cases(
            testset,
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            case_ids=["missing"],
            knowledge_base_root=knowledge_base_root,
        )
    with pytest.raises(EmptyTestsetSelectionError):
        select_experiment_cases(
            testset.model_copy(update={"cases": ()}),
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            case_ids=None,
            knowledge_base_root=knowledge_base_root,
        )


def test_concept_paths_outside_the_knowledge_base_are_dropped(tmp_path):
    knowledge_base_root = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    knowledge_base_root.mkdir()
    (knowledge_base_root / "inside.md").write_text("inside", encoding="utf-8")
    (tmp_path / "outside.md").write_text("outside", encoding="utf-8")

    assert existing_concept_paths(
        knowledge_base_root,
        ["inside.md", "../outside.md", str(tmp_path / "outside.md"), "missing.md"],
    ) == ("inside.md",)


def testsets_client(tmp_path: Path):
    write_demo_bundle(tmp_path / "knowledge_bases" / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path / "knowledge_bases")
    return client


def test_testset_api_crud_assignment_and_import_export(tmp_path):
    with testsets_client(tmp_path) as client:
        unknown_knowledge_base = client.post(
            "/testsets", json={"name": "Bad", "knowledge_base_ids": ["absent_kb"]}
        )
        created = client.post(
            "/testsets",
            json={
                "name": "Onboarding",
                "description": "First week questions",
                "cases": [{"question": "Badge?", "expected_answer": "Front desk"}],
            },
        )
        testset_id = created.json()["testset_id"]
        assigned = client.put(
            f"/testsets/{testset_id}/knowledge-bases",
            json={"knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID]},
        )
        listed_for_knowledge_base = client.get(
            "/testsets", params={"knowledge_base_id": DEMO_KNOWLEDGE_BASE_ID}
        )
        renamed = client.patch(f"/testsets/{testset_id}", json={"name": "Week one"})
        added_case = client.post(
            f"/testsets/{testset_id}/cases",
            json={"question": "PTO?", "expected_answer": "26 days", "category": "policies"},
        )
        case_id = added_case.json()["case_id"]
        cleared_category = client.patch(
            f"/testsets/{testset_id}/cases/{case_id}", json={"category": None}
        )
        rejected_clear = client.patch(
            f"/testsets/{testset_id}/cases/{case_id}", json={"question": None}
        )
        exported = client.get(f"/testsets/{testset_id}/export")
        imported = client.post("/testsets/import", json=exported.json())
        duplicate_case_ids = client.post(
            "/testsets/import",
            json={
                "name": "Duplicates",
                "cases": [
                    {"case_id": "same", "question": "Q?", "expected_answer": "A"},
                    {"case_id": "same", "question": "Q2?", "expected_answer": "B"},
                ],
            },
        )
        deleted_case = client.delete(f"/testsets/{testset_id}/cases/{case_id}")
        missing_case = client.delete(f"/testsets/{testset_id}/cases/{case_id}")
        deleted = client.delete(f"/testsets/{testset_id}")
        missing = client.get(f"/testsets/{testset_id}")

    assert unknown_knowledge_base.status_code == 422
    assert created.status_code == 201, created.text
    assert created.json()["source"] == "user"
    assert assigned.json()["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
    assert [summary["case_count"] for summary in listed_for_knowledge_base.json()] == [1]
    assert renamed.json()["name"] == "Week one"
    assert renamed.json()["description"] == "First week questions"
    assert added_case.status_code == 201
    assert cleared_category.json()["category"] is None
    assert cleared_category.json()["question"] == "PTO?"
    assert rejected_clear.status_code == 422
    assert exported.json()["testset_id"] == testset_id
    assert [case["question"] for case in exported.json()["cases"]] == ["Badge?", "PTO?"]
    assert imported.status_code == 201
    assert imported.json()["testset_id"] != testset_id
    assert [case["case_id"] for case in imported.json()["cases"]] == [
        case["case_id"] for case in exported.json()["cases"]
    ]
    assert duplicate_case_ids.status_code == 422
    assert deleted_case.status_code == 204
    assert missing_case.status_code == 404
    assert deleted.status_code == 204
    assert missing.status_code == 404


async def test_assignment_keeps_knowledge_bases_that_left_the_disk(tmp_path):
    knowledge_bases_directory = tmp_path / "knowledge_bases"
    (knowledge_bases_directory / DEMO_KNOWLEDGE_BASE_ID).mkdir(parents=True)
    store = connected_app_database(tmp_path / "rag.sqlite3").testsets
    await store.save(make_testset("d", name="Demo", knowledge_base_ids=("removed_kb",)))
    service = TestsetService(store=store, knowledge_bases_directory=knowledge_bases_directory)

    kept = await service.assign_knowledge_bases(
        "d", KnowledgeBaseAssignment(knowledge_base_ids=("removed_kb", DEMO_KNOWLEDGE_BASE_ID))
    )
    unassigned = await service.assign_knowledge_bases(
        "d", KnowledgeBaseAssignment(knowledge_base_ids=())
    )

    assert kept.knowledge_base_ids == (DEMO_KNOWLEDGE_BASE_ID, "removed_kb")
    assert unassigned.knowledge_base_ids == ()
    with pytest.raises(UnknownKnowledgeBaseError):
        await service.assign_knowledge_bases(
            "d", KnowledgeBaseAssignment(knowledge_base_ids=("removed_kb",))
        )


def _create_testset(client, name: str) -> str:
    return client.post("/testsets", json={"name": name}).json()["testset_id"]


def test_batch_delete_removes_every_testset(tmp_path):
    with testsets_client(tmp_path) as client:
        testset_ids = [_create_testset(client, "First"), _create_testset(client, "Second")]
        response = client.post("/testsets/batch-delete", json={"testset_ids": testset_ids})
        remaining = [summary["testset_id"] for summary in client.get("/testsets").json()]

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": testset_ids, "failures": []}
    assert not set(testset_ids) & set(remaining)


def test_batch_delete_reports_a_missing_testset_and_deletes_the_rest(tmp_path):
    with testsets_client(tmp_path) as client:
        testset_id = _create_testset(client, "Kept for deletion")
        single_missing = client.delete("/testsets/absent")
        response = client.post(
            "/testsets/batch-delete", json={"testset_ids": ["absent", testset_id]}
        )
        deleted = client.get(f"/testsets/{testset_id}")

    assert response.status_code == 200, response.text
    assert response.json() == {
        "deleted": [testset_id],
        "failures": [{"id": "absent", "detail": single_missing.json()["detail"]}],
    }
    assert deleted.status_code == 404


def test_batch_delete_rejects_an_empty_or_repeated_testset_list(tmp_path):
    with testsets_client(tmp_path) as client:
        empty = client.post("/testsets/batch-delete", json={"testset_ids": []})
        repeated = client.post("/testsets/batch-delete", json={"testset_ids": ["a", "a"]})

    assert empty.status_code == 422
    assert repeated.status_code == 422
