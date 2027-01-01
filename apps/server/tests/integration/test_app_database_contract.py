"""The promises of the app database, on SQLite and on Postgres.

Catches:
- a testset that loses the order of its cases, so two experiments cannot be compared by question
- a name search that treats an accented capital as another name, so one name exists twice
- a saved experiment that comes back changed, or that keeps the runs of an earlier save
- a long experiment that loses an answer, or the order of its answers, between two pages
- a paid embedding batch that a restart forgets
- an upgrade that loses the testsets of an older version, or that refuses the new sources
- an upgrade that leaves a saved Agentic experiment under a name that no screen can open
- an upgrade that renames the words of an answer or the parser tier with the same name
"""

import json
import sqlite3
from collections.abc import AsyncIterator, Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg
import pytest

from ragson_sdk.embedding_batches.schemas import EmbeddingBatchClientName, EmbeddingBatchHandle
from ragson_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from ragson_sdk.strategies.schemas import JustGrepParameters, StrategyParameterSet
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.app_database.errors import (
    SavedPromptNameTakenError,
    UnknownExperimentError,
    UnknownTestsetCaseError,
    UnknownTestsetError,
)
from ragson_server.infrastructure.app_database.schemas import (
    DefaultIndexRecord,
    ExperimentSummary,
    McpClientRecord,
    SavedPromptRecord,
    StoredExperiment,
    StoredRun,
    Testset,
    TestsetCase,
    TestsetSource,
    TestsetSummaryQuery,
)
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase

NOON = datetime(2026, 12, 29, 12, 0, tzinfo=UTC)
# The tables of a version before the benchmarks and before the record of a generation.
OLDER_TESTSET_TABLES = (
    """CREATE TABLE testsets (
        testset_id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
        source TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        CONSTRAINT testsets_source_check CHECK (source IN ('user', 'seed')))""",
    """CREATE TABLE testset_cases (
        testset_id TEXT NOT NULL REFERENCES testsets (testset_id), case_id TEXT NOT NULL,
        position INTEGER NOT NULL, question TEXT NOT NULL, expected_answer TEXT NOT NULL,
        category TEXT, expected_source_paths TEXT NOT NULL, PRIMARY KEY (testset_id, case_id))""",
    """INSERT INTO testsets VALUES ('old', 'Old questions', '', 'user',
        '2026-01-05T12:00:00+00:00', '2026-01-05T12:00:00+00:00')""",
    """INSERT INTO testset_cases VALUES
        ('old', 'c1', 0, 'How long does a refund take?', 'Five days.', NULL, '["refunds.md"]')""",
)
# An experiment that a version with the Agentic architecture saved.
AGENTIC_EXPERIMENT = {
    "contenders": [
        {
            "strategy": "agentic",
            "name": "Agentic · Top k 8",
            "parameters": {
                "simple": {"top_k": 8},
                "agentic": {"max_iterations": 3, "search_result_count": 9},
            },
        },
        {"strategy": "simple", "name": "Agentic parser", "parser_model": "agentic"},
    ],
    "scorecards": [{"strategy": "agentic"}, {"strategy": "simple"}],
}
AGENTIC_RUN = {"strategy": "agentic", "answer": 'The "agentic" way.', "found_by": "search"}
OpenDatabase = Callable[[], SqlAppDatabase]
RunStatements = Callable[[tuple[str, ...]], None]


@pytest.fixture(params=["sqlite", "postgres"])
def database_name(request) -> str:
    return request.param


@pytest.fixture
def open_database(
    database_name: str, tmp_path: Path, request: pytest.FixtureRequest
) -> OpenDatabase:
    if database_name == "sqlite":
        return lambda: SqlAppDatabase.for_sqlite(database_path=tmp_path / "app.sqlite3")
    database_url = request.getfixturevalue("postgres_database_url")
    return lambda: SqlAppDatabase.for_postgres(database_url=database_url)


@pytest.fixture
async def database(open_database: OpenDatabase) -> AsyncIterator[AppDatabase]:
    client = open_database()
    await client.connect()
    yield client
    await client.close()


def case(case_id: str, question: str = "How long does a refund take?") -> TestsetCase:
    return TestsetCase(
        case_id=case_id,
        question=question,
        expected_answer="Five days.",
        category="refunds",
        expected_source_paths=("refunds.md", "políticas/plazos.md"),
    )


def testset(
    testset_id: str = "refunds",
    *,
    cases: tuple[TestsetCase, ...] = (),
    knowledge_base_ids: tuple[str, ...] = ("refund_kb",),
    source: TestsetSource = "user",
) -> Testset:
    return Testset(
        testset_id=testset_id,
        name=f"Name of {testset_id}",
        source=source,
        knowledge_base_ids=knowledge_base_ids,
        cases=cases,
        created_at=NOON,
        updated_at=NOON,
    )


async def test_a_testset_keeps_the_order_of_its_cases(database: AppDatabase) -> None:
    written = testset(cases=(case("z"), case("a"), case("m")))

    await database.testsets.save(written)

    assert await database.testsets.get("refunds") == written


async def test_an_edited_case_keeps_its_place_and_a_new_case_goes_last(
    database: AppDatabase,
) -> None:
    await database.testsets.save(testset(cases=(case("z"), case("a"))))

    await database.testsets.save_case("refunds", case("z", "Is it free?"), updated_at=NOON)
    await database.testsets.save_case("refunds", case("b"), updated_at=NOON)

    stored = await database.testsets.get("refunds")
    assert [(found.case_id, found.question) for found in stored.cases] == [
        ("z", "Is it free?"),
        ("a", "How long does a refund take?"),
        ("b", "How long does a refund take?"),
    ]


async def test_a_deleted_testset_leaves_no_case_for_a_new_one_with_its_id(
    database: AppDatabase,
) -> None:
    await database.testsets.save(testset(cases=(case("a"),)))

    await database.testsets.delete("refunds")

    with pytest.raises(UnknownTestsetError):
        await database.testsets.get("refunds")
    await database.testsets.save(testset())
    assert (await database.testsets.get("refunds")).cases == ()


async def test_a_change_to_a_missing_record_names_what_is_missing(database: AppDatabase) -> None:
    await database.testsets.save(testset())

    with pytest.raises(UnknownTestsetError, match="gone"):
        await database.testsets.save_case("gone", case("a"), updated_at=NOON)
    with pytest.raises(UnknownTestsetCaseError, match="case gone not found in testset refunds"):
        await database.testsets.delete_case("refunds", "gone", updated_at=NOON)
    with pytest.raises(UnknownExperimentError, match="gone"):
        await database.experiments.get("gone")


async def test_the_testsets_of_a_knowledge_base_are_the_ones_assigned_to_it(
    database: AppDatabase,
) -> None:
    await database.testsets.save(testset("refunds", cases=(case("a"), case("b"))))
    await database.testsets.save(testset("shipping", knowledge_base_ids=("shipping_kb",)))

    summaries = await database.testsets.list_summaries(
        TestsetSummaryQuery(knowledge_base_id="refund_kb")
    )

    assert [(summary.testset_id, summary.case_count) for summary in summaries] == [("refunds", 2)]


def experiment(*runs: StoredRun, holds_only_changed_runs: bool = False) -> StoredExperiment:
    return StoredExperiment(
        summary=ExperimentSummary(
            experiment_id="e1",
            name="¿Qué índice gana? 🎩",
            testset_id="refunds",
            testset_name="Refunds",
            knowledge_base_id="refund_kb",
            strategies=("simple", "simple"),
            contender_names=("Simple", "Simple + Rewrite"),
            status="completed",
            created_at=NOON,
            finished_at=NOON + timedelta(minutes=3),
        ),
        payload_json='{"winner": "Simple"}',
        runs=runs,
        holds_only_changed_runs=holds_only_changed_runs,
    )


def run(case_position: int, run_position: int, answer: str) -> StoredRun:
    return StoredRun(
        case_position=case_position,
        run_position=run_position,
        payload_json=f'{{"answer": "{answer}"}}',
    )


async def test_a_finished_experiment_reads_back_equal(database: AppDatabase) -> None:
    written = experiment(run(0, 0, "first"), run(0, 1, "second"), run(1, 0, "third"))

    await database.experiments.save(written)

    assert await database.experiments.get("e1") == written
    assert await database.experiments.list_summaries(limit=5) == (written.summary,)


async def test_a_partial_save_keeps_the_other_runs_and_a_full_save_removes_them(
    database: AppDatabase,
) -> None:
    await database.experiments.save(experiment(run(0, 0, "first"), run(1, 0, "second")))

    await database.experiments.save(experiment(run(1, 0, "changed"), holds_only_changed_runs=True))
    after_the_partial_save = await database.experiments.get("e1")
    await database.experiments.save(experiment(run(0, 0, "only")))
    after_the_full_save = await database.experiments.get("e1")

    assert after_the_partial_save.runs == (run(0, 0, "first"), run(1, 0, "changed"))
    assert after_the_full_save.runs == (run(0, 0, "only"),)


async def test_the_pages_of_a_long_experiment_hold_every_run_in_order(
    database: AppDatabase,
) -> None:
    in_order = tuple(run(case, position, "yes") for case in range(35) for position in (0, 1))
    await database.experiments.save(experiment(*reversed(in_order)))

    pages = [page async for page in database.experiments.iter_run_pages("e1")]

    assert [len(page) for page in pages] == [32, 32, 6]
    assert tuple(stored_run for page in pages for stored_run in page) == in_order


def prompt(prompt_id: str, name: str) -> SavedPromptRecord:
    return SavedPromptRecord(
        prompt_id=prompt_id,
        name=name,
        description="",
        text="Answer in one sentence.",
        created_at=NOON,
        updated_at=NOON,
    )


@pytest.mark.parametrize(("saved_name", "searched_name"), [("Short", "SHORT"), ("ÁREA", "área")])
async def test_a_name_search_ignores_the_case_of_each_letter(
    database: AppDatabase, saved_name: str, searched_name: str
) -> None:
    await database.prompts.save(prompt("p1", saved_name))

    assert await database.prompts.find_by_name(searched_name) == prompt("p1", saved_name)


async def test_two_prompts_never_have_the_same_name(database: AppDatabase) -> None:
    await database.prompts.save(prompt("p1", "Short"))

    with pytest.raises(SavedPromptNameTakenError):
        await database.prompts.save(prompt("p2", "Short"))

    assert await database.prompts.list_all() == (prompt("p1", "Short"),)


async def test_a_second_default_index_replaces_the_first(database: AppDatabase) -> None:
    first = DefaultIndexRecord(
        knowledge_base_id="refund_kb",
        vector_store_connection_id="env:qdrant",
        embedding_model="small",
        updated_at=NOON,
    )
    second = first.model_copy(
        update={"vector_store_connection_id": "env:pgvector", "embedding_model": "large"}
    )

    await database.default_indexes.save(first)
    await database.default_indexes.save(second)

    assert await database.default_indexes.list_all() == (second,)


async def test_a_late_report_of_an_agent_never_moves_its_last_call_back(
    database: AppDatabase,
) -> None:
    newest = McpClientRecord(
        client_name="claude-code",
        client_version="2",
        first_seen_at=NOON,
        last_seen_at=NOON + timedelta(hours=1),
    )
    late = McpClientRecord(
        client_name="claude-code",
        client_version="1",
        first_seen_at=NOON - timedelta(hours=1),
        last_seen_at=NOON,
    )

    await database.mcp_clients.record([newest])
    await database.mcp_clients.record([late])

    assert await database.mcp_clients.list_all() == (
        newest.model_copy(update={"first_seen_at": NOON - timedelta(hours=1)}),
    )


async def test_a_paid_batch_is_known_after_a_restart(open_database: OpenDatabase) -> None:
    checkpoint = EmbeddingBatchCheckpoint(
        collection="refund_kb__default",
        chunk_digest="digest",
        handles=(
            EmbeddingBatchHandle(
                batch_id="batch_1",
                client=EmbeddingBatchClientName.LITELLM,
                model="small",
                item_ids=("a#0", "a#1"),
                items_per_request=2,
            ),
        ),
    )
    before_the_restart = open_database()
    await before_the_restart.connect()
    await before_the_restart.index_builds.save_checkpoint(checkpoint)
    await before_the_restart.close()

    after_the_restart = open_database()
    await after_the_restart.connect()

    assert await after_the_restart.index_builds.load_checkpoint("refund_kb__default") == checkpoint
    await after_the_restart.close()


@pytest.fixture
def run_statements(
    database_name: str, tmp_path: Path, request: pytest.FixtureRequest
) -> RunStatements:
    """Writes to the database file or the Postgres database without Ragson."""

    def run_all(statements: tuple[str, ...]) -> None:
        if database_name == "sqlite":
            with sqlite3.connect(tmp_path / "app.sqlite3") as sqlite_connection:
                for statement in statements:
                    sqlite_connection.execute(statement)
            sqlite_connection.close()
            return
        with psycopg.connect(request.getfixturevalue("postgres_database_url")) as connection:
            for statement in statements:
                connection.execute(statement.encode())

    return run_all


@pytest.fixture
def older_database(open_database: OpenDatabase, run_statements: RunStatements) -> OpenDatabase:
    """A database that an older version of Ragson wrote."""
    run_statements(OLDER_TESTSET_TABLES)
    return open_database


@pytest.fixture
async def agentic_database(
    open_database: OpenDatabase, run_statements: RunStatements
) -> OpenDatabase:
    """A database with one experiment of the Agentic architecture."""
    current_tables = open_database()
    await current_tables.connect()
    await current_tables.close()
    run_statements(
        (
            f"""INSERT INTO experiments (experiment_id, name, testset_id, status, strategies,
                contender_names, created_at, payload) VALUES ('old', 'Old', 'refunds', 'completed',
                '["agentic", "simple"]', '["Agentic · Top k 8", "Agentic parser"]',
                '2026-01-05T12:00:00+00:00', '{json.dumps(AGENTIC_EXPERIMENT)}')""",
            f"INSERT INTO experiment_runs VALUES ('old', 0, 0, '{json.dumps(AGENTIC_RUN)}')",
        )
    )
    return open_database


async def test_an_upgrade_keeps_the_testsets_and_accepts_the_new_sources(
    older_database: OpenDatabase,
) -> None:
    database = older_database()
    await database.connect()

    kept = await database.testsets.get("old")
    await database.testsets.save(testset("official", source="benchmark"))

    assert (kept.name, [(found.case_id, found.question) for found in kept.cases]) == (
        "Old questions",
        [("c1", "How long does a refund take?")],
    )
    assert await database.testsets.contains("official")
    await database.close()


async def test_a_second_start_changes_nothing(older_database: OpenDatabase) -> None:
    first_start = older_database()
    await first_start.connect()
    after_the_first_start = await first_start.testsets.get("old")
    await first_start.close()

    second_start = older_database()
    await second_start.connect()

    assert await second_start.testsets.get("old") == after_the_first_start
    await second_start.close()


async def test_an_upgrade_opens_an_agentic_experiment_as_just_grep(
    agentic_database: OpenDatabase,
) -> None:
    database = agentic_database()
    await database.connect()

    upgraded = await database.experiments.get("old")
    payload = json.loads(upgraded.payload_json)
    opened, other = payload["contenders"]

    assert upgraded.summary.strategies == ("just_grep", "simple")
    assert upgraded.summary.contender_names == ("Just grep · Top k 8", "Agentic parser")
    assert (opened["strategy"], opened["name"]) == ("just_grep", "Just grep · Top k 8")
    assert opened["parameters"] == {"simple": {"top_k": 8}, "just_grep": {"max_iterations": 3}}
    parameters = StrategyParameterSet.model_validate(opened["parameters"])
    assert parameters.parameters_of("just_grep") == JustGrepParameters(max_iterations=3)
    assert other == AGENTIC_EXPERIMENT["contenders"][1]
    assert payload["scorecards"] == [{"strategy": "just_grep"}, {"strategy": "simple"}]
    assert json.loads(upgraded.runs[0].payload_json) == {**AGENTIC_RUN, "strategy": "just_grep"}
    await database.close()


async def test_a_second_start_leaves_a_renamed_experiment_alone(
    agentic_database: OpenDatabase,
) -> None:
    first_start = agentic_database()
    await first_start.connect()
    after_the_first_start = await first_start.experiments.get("old")
    await first_start.close()

    second_start = agentic_database()
    await second_start.connect()

    assert await second_start.experiments.get("old") == after_the_first_start
    await second_start.close()
