import pytest

from ragson_sdk.language_models.schemas import ToolCall
from ragson_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.query_table import QueryTableTool
from ragson_sdk.strategies.agent_tools.read_document import ReadDocumentTool, stored_table_answer
from ragson_sdk.strategies.agentic_toolbox import AgenticToolbox
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    NavigationRequest,
)
from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_sdk.tables.profiling import typed_table
from ragson_sdk.tables.stores.sqlite import SqliteTableStore
from ragson_sdk.tables.writing import write_tables
from ragson_sdk.testing.knowledge import write_asset

CONTEXT = AgentToolContext(knowledge_base_ids=("sales",), index_id="default")


async def test_toolbox_reports_unknown_tools_and_bad_arguments():
    toolbox = AgenticToolbox(tools=(), context=CONTEXT, max_tool_result_characters=100)
    assert (
        await toolbox.execute(ToolCall(call_id="1", name="drop_tables", arguments={}))
    ).text == ("unknown tool: drop_tables")
    assert toolbox.tool_specs() == ()


def test_navigation_prompt_keeps_the_question_out_of_the_system_message():
    prompt = AgentNavigationPrompt()
    request = NavigationRequest(question="What grew?", max_tool_turns=6)
    system, user = prompt.messages(request)
    assert system.role == "system"
    assert system.content == prompt.instruction(request)
    assert "What grew?" not in system.content
    assert user.content is not None
    assert user.content.endswith("Question: What grew?\n\nTool turns: at most 6.")


def test_navigation_prompt_lists_extra_tool_guidance_in_the_instruction():
    prompt = AgentNavigationPrompt()
    request = NavigationRequest(
        question="What grew?", max_tool_turns=6, tool_guidance=("query_table: run one SELECT.",)
    )
    assert prompt.instruction(request).endswith("More tools:\n- query_table: run one SELECT.")


@pytest.fixture
def table_toolbox(tmp_path):
    table = typed_table(
        table_id="travel_expenses",
        source_file="travel-expenses.csv",
        sheet=None,
        header=("Category", "Amount USD", "Status"),
        rows=(
            ("Hotel", "412.10", "Approved"),
            ("Hotel", "100.00", "Rejected"),
            ("Taxi", "12.40", "Approved"),
            ("Hotel", "87.90", "Approved"),
        ),
    )
    write_tables(tmp_path / "sales.sqlite3", [table])
    store = SqliteTableStore(
        database_path_of=lambda knowledge_base_id: tmp_path / f"{knowledge_base_id}.sqlite3"
    )
    return AgenticToolbox(
        tools=(QueryTableTool(table_store=store, max_rows=2),),
        context=CONTEXT,
        max_tool_result_characters=1000,
    )


def _query_call(sql, table_id="travel_expenses"):
    return ToolCall(call_id="q", name="query_table", arguments={"table_id": table_id, "sql": sql})


async def test_query_table_returns_exact_totals_and_records_each_query(table_toolbox):
    total = (
        await table_toolbox.execute(
            _query_call(
                "SELECT SUM(amount_usd) AS total FROM travel_expenses "
                "WHERE category = 'Hotel' AND status = 'Approved'"
            )
        )
    ).text
    rows = (await table_toolbox.execute(_query_call("SELECT category FROM travel_expenses"))).text
    assert total == "| total |\n| --- |\n| 500.0 |"
    assert rows.endswith("(only the first 2 rows are shown)")
    assert [chunk.signals.found_by for chunk in table_toolbox.touched_chunks] == [
        "query_table",
        "query_table",
    ]


async def test_query_table_turns_refusals_into_text(table_toolbox):
    assert (
        await table_toolbox.execute(_query_call("DELETE FROM travel_expenses"))
    ).text.startswith("the query was refused")
    assert (await table_toolbox.execute(_query_call("SELECT 1", table_id="other"))).text == (
        "table not found: other"
    )
    assert table_toolbox.touched_chunks == ()


@pytest.fixture
def document_reader(tmp_path):
    sales = tmp_path / "sales"
    write_asset(sales, "q3-sales-review.pptx", parse="# Q3 sales review\n\nEMEA grew.")
    write_asset(sales, "travel.csv", parse="| trip | usd |")
    write_asset(sales, "Sales 2026.xlsx", parse="## Q3 Orders")
    write_asset(sales, "header-only.csv", parse="| region |")
    return ConvertedMarkdownReader(
        knowledge_base_root_of=lambda knowledge_base_id: tmp_path / knowledge_base_id
    )


def _document_reading(document_reader, queryable_table_ids):
    toolbox = AgenticToolbox(
        tools=(
            ReadDocumentTool(
                document_reader=document_reader,
                max_characters=14,
                queryable_table_ids=queryable_table_ids,
            ),
        ),
        context=CONTEXT,
        max_tool_result_characters=1000,
    )

    async def read(file_name):
        return (
            await toolbox.execute(
                ToolCall(call_id="r", name="read_document", arguments={"file_name": file_name})
            )
        ).text

    return toolbox, read


async def test_read_document_returns_the_text_when_tables_cannot_be_queried(document_reader):
    toolbox, read = _document_reading(document_reader, {})
    assert await read("q3-sales-review.pptx") == "# Q3 sales rev\n\n(cut at 14 characters)"
    assert await read("travel.csv") == "| trip | usd |"
    assert await read("../upload.json") == "document not found: ../upload.json"
    assert [chunk.concept_path for chunk in toolbox.touched_chunks] == [
        "q3-sales-review.pptx",
        "travel.csv",
    ]


async def test_read_document_names_the_stored_tables_of_a_queryable_file(document_reader):
    travel_id = asset_table_identifier("travel.csv")
    sales_id = asset_table_identifier("Sales 2026.xlsx")
    stored_tables = {
        "sales": (travel_id, f"{travel_id}_2", f"{sales_id}__q3_orders", f"{sales_id}__regions")
    }
    toolbox, read = _document_reading(document_reader, stored_tables)
    assert await read("travel.csv") == stored_table_answer((travel_id, f"{travel_id}_2"))
    assert await read("Sales 2026.xlsx") == stored_table_answer(
        (f"{sales_id}__q3_orders", f"{sales_id}__regions")
    )
    assert await read("header-only.csv") == "| region |"
    assert toolbox.touched_chunks[-1].concept_path == "header-only.csv"


async def test_query_table_accepts_any_case_and_returns_binary_cells_as_hex(table_toolbox):
    assert (
        await table_toolbox.execute(_query_call("SELECT x'ff' AS raw", table_id="Travel_Expenses"))
    ).text == "| raw |\n| --- |\n| ff |"


async def test_query_table_reports_sql_errors_and_oversized_values(table_toolbox):
    assert (await table_toolbox.execute(_query_call("SELECT ?"))).text.startswith(
        "the query failed"
    )
    assert (
        await table_toolbox.execute(_query_call("SELECT length(randomblob(500000000))"))
    ).text.startswith("the query failed")
