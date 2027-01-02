"""The document and table tools of an agent, inside the filter of the question.

Catches:
- a document outside the filter that the agent reads whole
- a table outside the filter that the agent queries, joins, counts or finds in the schema,
  also through a USING or a NATURAL join, which the permission check of SQLite does not see
- a large table that a filtered query copies past its time limit
- a filter that also hides the tables and the queries that it allows
"""

from pathlib import Path

import pytest

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.query_table import QueryTableTool
from ragson_sdk.strategies.agent_tools.read_document import ReadDocumentTool
from ragson_sdk.strategies.agent_tools.visible_concepts import visible_concepts, visible_table_ids
from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_sdk.tables.schemas import (
    ColumnType,
    SqliteTableStoreConfig,
    StoredTable,
    TableColumn,
)
from ragson_sdk.tables.stores.sqlite import SqliteTableStore
from ragson_sdk.tables.writing import write_tables

EVERY_FILE = AgentToolContext(knowledge_base_ids=("shop",))
PUBLIC_FILTER = ConceptFilter(root_folders=("public",))
PUBLIC_ONLY = EVERY_FILE.model_copy(update={"concept_filter": PUBLIC_FILTER})
PRICES = asset_table_identifier("public/prices.csv")
SALARIES = asset_table_identifier("private/salaries.csv")


def amounts(table_id: str, amount: str) -> StoredTable:
    return StoredTable(
        table_id=table_id,
        source_file=table_id,
        sheet=None,
        columns=(TableColumn(name="amount", label="amount", type=ColumnType.INTEGER),),
        rows=((amount,),),
    )


@pytest.fixture
def knowledge_bases(tmp_path: Path) -> Path:
    """One knowledge base with a public and a private spreadsheet, and a guide in each folder."""
    write_tables(tmp_path / "tables.sqlite3", [amounts(PRICES, "10"), amounts(SALARIES, "99")])
    for name in (
        "public/prices.csv",
        "private/salaries.csv",
        "public/guide.txt",
        "private/plan.txt",
    ):
        original = tmp_path / "shop" / name
        original.parent.mkdir(parents=True, exist_ok=True)
        original.write_text("original", encoding="utf-8")
        file_name = original.name
        original.with_name(f"{file_name}.md").write_text(
            f"---\ntype: note\ntitle: {file_name}\nresource: {file_name}\n---\n", encoding="utf-8"
        )
        parse = tmp_path / "shop" / ".parsed" / f"{name}.md"
        parse.parent.mkdir(parents=True, exist_ok=True)
        parse.write_text(f"The text of {file_name}", encoding="utf-8")
    return tmp_path


@pytest.fixture
def concept_lookup(knowledge_bases: Path) -> ConceptLookup:
    return ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=knowledge_bases)


@pytest.fixture
def query_table(knowledge_bases: Path) -> QueryTableTool:
    """The tool as the server builds it for a question that asks only for public files."""
    return QueryTableTool(
        table_store=SqliteTableStore(database_path_of=lambda _: knowledge_bases / "tables.sqlite3"),
        table_ids={"shop": (PRICES,)},
        max_rows=10,
    )


@pytest.mark.parametrize(
    ("context", "file_name", "text"),
    [
        (PUBLIC_ONLY, "plan.txt", "document not found: plan.txt"),
        (PUBLIC_ONLY, "private/plan.txt", "document not found: private/plan.txt"),
        (PUBLIC_ONLY, "guide.txt", "The text of guide.txt"),
        (EVERY_FILE, "plan.txt", "The text of plan.txt"),
    ],
)
async def test_read_document_opens_only_the_originals_inside_the_filter(
    knowledge_bases: Path,
    concept_lookup: ConceptLookup,
    context: AgentToolContext,
    file_name: str,
    text: str,
):
    tool = ReadDocumentTool(
        document_reader=ConvertedMarkdownReader(
            knowledge_base_root_of=lambda knowledge_base_id: knowledge_bases / knowledge_base_id
        ),
        concept_lookup=concept_lookup,
        queryable_table_ids={},
    )

    assert (await tool.run({"file_name": file_name}, context)).text == text


async def test_a_table_is_visible_when_its_file_is(concept_lookup: ConceptLookup):
    concepts = await visible_concepts(concept_lookup, ("shop", "empty"), PUBLIC_FILTER)

    stored = {"shop": (PRICES, f"{PRICES}__q1", f"{PRICES}_2", SALARIES), "empty": (SALARIES,)}

    assert visible_table_ids(stored, concepts) == {"shop": (PRICES, f"{PRICES}__q1", f"{PRICES}_2")}


async def test_a_table_outside_the_filter_is_not_found(query_table: QueryTableTool):
    query = {"table_id": SALARIES, "sql": f"SELECT amount FROM {SALARIES}"}

    assert (await query_table.run(query, PUBLIC_ONLY)).text == f"table not found: {SALARIES}"


@pytest.mark.parametrize(
    "sql",
    [
        f"SELECT s.amount FROM {PRICES} JOIN {SALARIES} s",
        f"SELECT amount FROM {PRICES} FULL JOIN {SALARIES} USING (amount)",
        f"SELECT count(*) FROM {PRICES} NATURAL JOIN {SALARIES}",
        f"SELECT count(*) FROM {SALARIES.upper()}",
        f"SELECT (SELECT max(amount) FROM {SALARIES}) FROM {PRICES}",
        f"WITH hidden AS (SELECT * FROM {SALARIES}) SELECT * FROM hidden",
        f"SELECT amount FROM main.{SALARIES}",
    ],
)
async def test_the_sql_of_an_allowed_table_finds_no_hidden_one(
    query_table: QueryTableTool, sql: str
):
    output = await query_table.run({"table_id": PRICES, "sql": sql}, PUBLIC_ONLY)

    assert output.text.startswith("the query failed: no such table: ")


async def test_the_schema_names_no_hidden_table(query_table: QueryTableTool):
    sql = f"SELECT name FROM sqlite_schema WHERE name <> '{PRICES}x'"

    output = await query_table.run({"table_id": PRICES, "sql": sql}, PUBLIC_ONLY)

    assert output.text == f"| name |\n| --- |\n| {PRICES} |"


@pytest.mark.parametrize(
    "sql",
    [
        f"SELECT sum(amount) AS answer FROM {PRICES}",
        f"WITH cheap AS (SELECT * FROM {PRICES}) SELECT count(*) * 10 AS answer FROM cheap",
        f"SELECT t.amount AS answer FROM (SELECT amount FROM {PRICES.upper()}) t",
    ],
)
async def test_the_filter_leaves_the_queries_of_an_allowed_table(
    query_table: QueryTableTool, sql: str
):
    output = await query_table.run({"table_id": PRICES, "sql": sql}, PUBLIC_ONLY)

    assert output.text == "| answer |\n| --- |\n| 10 |"


async def test_a_question_with_no_filter_still_joins_every_table(knowledge_bases: Path):
    query_table = QueryTableTool(
        table_store=SqliteTableStore(database_path_of=lambda _: knowledge_bases / "tables.sqlite3"),
        table_ids={"shop": (PRICES, SALARIES)},
        max_rows=10,
    )
    sql = f"SELECT s.amount FROM {PRICES} JOIN {SALARIES} s"

    output = await query_table.run({"table_id": PRICES, "sql": sql}, EVERY_FILE)

    assert output.text == "| amount |\n| --- |\n| 99 |"


async def test_the_time_limit_covers_the_copy_of_a_large_table(tmp_path: Path):
    large = amounts(PRICES, "10").model_copy(update={"rows": (("10",),) * 50_000})
    write_tables(tmp_path / "tables.sqlite3", [large])
    query_table = QueryTableTool(
        table_store=SqliteTableStore(
            database_path_of=lambda _: tmp_path / "tables.sqlite3",
            config=SqliteTableStoreConfig(timeout_seconds=0.0001),
        ),
        table_ids={"shop": (PRICES,)},
        max_rows=10,
    )

    # The query itself reads no row, so only the copy can reach the limit.
    output = await query_table.run(
        {"table_id": PRICES, "sql": f"SELECT 1 FROM {PRICES} LIMIT 0"}, PUBLIC_ONLY
    )

    assert output.text == "the query took longer than 0.0001 seconds"
