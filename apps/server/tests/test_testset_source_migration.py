import sqlite3
from datetime import UTC, datetime

from ragson_server.infrastructure.app_database.schemas import (
    QueryType,
    QueryTypeQuota,
    TestPlan,
    Testset,
    TestsetCase,
    TestsetGenerationSummary,
    TestsetSummaryQuery,
)
from tests.conftest import connected_app_database

RECORDED_AT = "2026-10-01T09:00:00+00:00"
LEGACY_SCHEMA = """
CREATE TABLE datasets (
    dataset_id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CONSTRAINT datasets_source_check CHECK (source IN ('user', 'seed'))
);
CREATE INDEX datasets_by_name ON datasets (name);
CREATE TABLE dataset_cases (
    dataset_id TEXT NOT NULL REFERENCES datasets (dataset_id),
    case_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    question TEXT NOT NULL,
    expected_answer TEXT NOT NULL,
    category TEXT,
    expected_source_paths TEXT NOT NULL,
    PRIMARY KEY (dataset_id, case_id)
);
CREATE TABLE dataset_knowledge_bases (
    dataset_id TEXT NOT NULL REFERENCES datasets (dataset_id),
    knowledge_base_id TEXT NOT NULL,
    PRIMARY KEY (dataset_id, knowledge_base_id)
);
CREATE TABLE experiments (
    experiment_id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    dataset_id TEXT NOT NULL,
    dataset_name TEXT,
    knowledge_base_id TEXT,
    status TEXT NOT NULL,
    strategies TEXT NOT NULL,
    created_at TEXT NOT NULL,
    finished_at TEXT,
    payload TEXT NOT NULL
);
"""


async def write_legacy_database(database_path) -> None:
    with sqlite3.connect(database_path) as connection:
        connection.executescript(LEGACY_SCHEMA)
        connection.execute(
            "INSERT INTO datasets VALUES (?, ?, ?, ?, ?, ?)",
            ("legacy", "Legacy set", "", "user", RECORDED_AT, RECORDED_AT),
        )
        connection.execute(
            "INSERT INTO dataset_cases VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("legacy", "c1", 0, "What is BM25?", "A ranking function.", None, '["bm25.md"]'),
        )
        connection.execute(
            "INSERT INTO dataset_knowledge_bases VALUES (?, ?)", ("legacy", "demo_kb")
        )
        connection.execute(
            "INSERT INTO experiments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                "run-1",
                "Old run",
                "legacy",
                "Legacy set",
                "demo_kb",
                "completed",
                '["simple"]',
                RECORDED_AT,
                RECORDED_AT,
                "{}",
            ),
        )


def generated_testset() -> Testset:
    recorded_at = datetime(2026, 10, 22, tzinfo=UTC)
    return Testset(
        testset_id="generated",
        name="Generated set",
        source="generated",
        knowledge_base_ids=("demo_kb",),
        cases=(
            TestsetCase(
                case_id="demo_kb-001",
                question="What does BM25 rank?",
                expected_answer="Documents by term relevance.",
                category=QueryType.SINGLE_HOP_FACT.value,
            ),
        ),
        generation=TestsetGenerationSummary(
            connection_id="openrouter",
            model="vendor/model",
            plan=TestPlan(
                summary="Mostly single-hop facts.",
                quotas=(QueryTypeQuota(query_type=QueryType.SINGLE_HOP_FACT, count=1),),
            ),
            cases_kept=1,
            cases_dropped=0,
            generated_at=recorded_at,
        ),
        created_at=recorded_at,
        updated_at=recorded_at,
    )


async def index_names(database_path) -> set[str]:
    with sqlite3.connect(database_path) as connection:
        rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'index'")
        return {row[0] for row in rows}


async def table_names(database_path) -> set[str]:
    with sqlite3.connect(database_path) as connection:
        rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        return {row[0] for row in rows}


async def testsets_table_sql(database_path) -> str:
    with sqlite3.connect(database_path) as connection:
        return (
            connection.execute(
                "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'testsets'"
            )
        ).fetchone()[0]


async def test_old_sqlite_datasets_become_testsets_that_keep_their_rows(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    await write_legacy_database(database_path)

    app_database = connected_app_database(database_path)
    legacy = await app_database.testsets.get("legacy")
    await app_database.testsets.save(generated_testset())
    await app_database.close()

    assert legacy.knowledge_base_ids == ("demo_kb",)
    assert [case.case_id for case in legacy.cases] == ["c1"]
    assert legacy.generation is None
    assert "'benchmark'" in await testsets_table_sql(database_path)

    reopened = connected_app_database(database_path)
    stored = await reopened.testsets.get("generated")
    assert stored == generated_testset()
    assert (await reopened.testsets.get("legacy")).cases == legacy.cases
    sources = {
        summary.testset_id: summary.source
        for summary in await reopened.testsets.list_summaries(TestsetSummaryQuery())
    }
    assert sources == {"generated": "generated", "legacy": "user"}
    [experiment] = await reopened.experiments.list_summaries(10)
    assert (experiment.testset_id, experiment.testset_name) == ("legacy", "Legacy set")
    await reopened.close()
    assert {"testsets", "testset_cases", "testset_knowledge_bases"} <= await table_names(
        database_path
    )
    assert not {"datasets", "dataset_cases", "dataset_knowledge_bases"} & await table_names(
        database_path
    )
    assert {"testsets_by_name", "testset_knowledge_bases_by_knowledge_base"} <= await index_names(
        database_path
    )
    assert "datasets_by_name" not in await index_names(database_path)


GENERATED_SOURCE_SCHEMA = """
CREATE TABLE testsets (
    testset_id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    generation TEXT,
    CONSTRAINT testsets_source_check CHECK (source IN ('user', 'seed', 'generated'))
);
"""


def benchmark_testset() -> Testset:
    recorded_at = datetime(2026, 12, 14, tzinfo=UTC)
    return Testset(
        testset_id="benchmark_frames",
        name="FRAMES",
        source="benchmark",
        knowledge_base_ids=("benchmark_frames",),
        created_at=recorded_at,
        updated_at=recorded_at,
    )


async def test_a_database_without_the_benchmark_source_accepts_a_benchmark_after_boot(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    with sqlite3.connect(database_path) as connection:
        connection.executescript(GENERATED_SOURCE_SCHEMA)
        connection.execute(
            "INSERT INTO testsets VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("kept", "Kept set", "", "generated", RECORDED_AT, RECORDED_AT, None),
        )

    app_database = connected_app_database(database_path)
    await app_database.testsets.save(benchmark_testset())
    await app_database.close()

    assert "'benchmark'" in await testsets_table_sql(database_path)
    reopened = connected_app_database(database_path)
    sources = {
        summary.testset_id: summary.source
        for summary in await reopened.testsets.list_summaries(TestsetSummaryQuery())
    }
    assert sources == {"benchmark_frames": "benchmark", "kept": "generated"}
