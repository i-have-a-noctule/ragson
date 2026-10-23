import sqlite3
from datetime import UTC, datetime

from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetCase,
    DatasetGenerationSummary,
    DatasetSummaryQuery,
    QueryType,
    QueryTypeQuota,
    TestPlan,
)
from rag_server.infrastructure.app_database.sql.app_database import SqlAppDatabase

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
"""


def write_legacy_database(database_path) -> None:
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


def generated_dataset() -> Dataset:
    recorded_at = datetime(2026, 10, 22, tzinfo=UTC)
    return Dataset(
        dataset_id="generated",
        name="Generated set",
        source="generated",
        knowledge_base_ids=("demo_kb",),
        cases=(
            DatasetCase(
                case_id="demo_kb-001",
                question="What does BM25 rank?",
                expected_answer="Documents by term relevance.",
                category=QueryType.SINGLE_HOP_FACT.value,
            ),
        ),
        generation=DatasetGenerationSummary(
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


def datasets_table_sql(database_path) -> str:
    with sqlite3.connect(database_path) as connection:
        return connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'datasets'"
        ).fetchone()[0]


def test_old_sqlite_datasets_accept_generated_source_and_keep_their_rows(tmp_path):
    database_path = tmp_path / "rag.sqlite3"
    write_legacy_database(database_path)

    app_database = SqlAppDatabase.for_sqlite(database_path=database_path)
    legacy = app_database.datasets.get("legacy")
    app_database.datasets.save(generated_dataset())
    app_database.close()

    assert legacy.knowledge_base_ids == ("demo_kb",)
    assert [case.case_id for case in legacy.cases] == ["c1"]
    assert legacy.generation is None
    assert "'generated'" in datasets_table_sql(database_path)

    reopened = SqlAppDatabase.for_sqlite(database_path=database_path)
    stored = reopened.datasets.get("generated")
    assert stored == generated_dataset()
    assert reopened.datasets.get("legacy").cases == legacy.cases
    sources = {
        summary.dataset_id: summary.source
        for summary in reopened.datasets.list_summaries(DatasetSummaryQuery())
    }
    assert sources == {"generated": "generated", "legacy": "user"}
    reopened.close()
